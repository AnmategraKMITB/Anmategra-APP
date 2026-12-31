import { TRPCError } from '@trpc/server';
import { eq, ilike, inArray, ne } from 'drizzle-orm';
import { and, desc, or } from 'drizzle-orm';
import { z } from 'zod';
import { supportLifecycle } from '~/lib/lifecycle/support';
import { transition } from '~/server/api/lifecycle';
import { adminPermissionProcedure, createTRPCRouter } from '~/server/api/trpc';
import {
  GetAllReportsAdminInputSchema,
  GetAllReportsAdminOutputSchema,
  SetReportStatusInputSchema,
  SetReportStatusOutputSchema,
  UploadAlumniCsvInputSchema,
  UploadAlumniCsvOutputSchema,
} from '~/server/api/types/admin.type';
import { adminAudit, alumniPending, mahasiswa } from '~/server/db/schema';
import { support } from '~/server/db/schema';
import { lockAlumniImport } from '~/server/mahasiswa-record';

/** Batas baris per INSERT; Postgres membatasi jumlah parameter satu query. */
const PENDING_BATCH = 1000;

export const adminRouter = createTRPCRouter({
  getAllReportsAdmin: adminPermissionProcedure('reports.read')
    .input(GetAllReportsAdminInputSchema)
    .output(GetAllReportsAdminOutputSchema)
    .query(async ({ ctx, input }) => {
      try {
        const reports = await ctx.db
          .select()
          .from(support)
          .where(
            and(
              // Draf milik pelapor; status lama ikut supaya tidak hilang.
              ne(support.status, 'Draft'),
              input.status ? eq(support.status, input.status) : undefined,
              input.search
                ? or(
                    ilike(support.subject, `%${input.search}%`),
                    ilike(support.description, `%${input.search}%`),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(support.created_at));
        return {
          reports: reports.map((report) => ({
            id: report.id,
            subject: report.subject,
            urgent: report.urgent,
            description: report.description,
            status: report.status,
            attachment: report.attachment ?? undefined,
            created_at: report.created_at.toISOString(),
            updated_at: report.updated_at.toISOString(),
          })),
        };
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Gagal fetch laporan',
        });
      }
    }),

  setReportStatus: adminPermissionProcedure('reports.write')
    .input(SetReportStatusInputSchema)
    .output(SetReportStatusOutputSchema)
    .mutation(async ({ ctx, input }) => {
      const existingReport = await ctx.db.query.support.findFirst({
        where: eq(support.id, input.id),
      });

      if (!existingReport) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Laporan tidak ditemukan',
        });
      }

      if (existingReport.status === input.status) {
        return {
          success: true,
          message: 'Status laporan sudah diatur ke nilai yang diinginkan',
        };
      }

      await transition(ctx.db, supportLifecycle, {
        table: support,
        column: support.status,
        where: eq(support.id, input.id),
        from: existingReport.status,
        to: input.status,
        ctx: undefined,
      });
      return { success: true, message: 'Status laporan berhasil diperbarui' };
    }),

  // H-03: upload CSV wisuda. NIM yang match akun terdaftar langsung jadi
  // alumni; NIM yang belum terdaftar disimpan sebagai pending dan otomatis
  // diterapkan saat mahasiswa itu sign-in pertama kali (lihat auth.ts).
  uploadAlumniCsv: adminPermissionProcedure('alumni.write')
    .input(UploadAlumniCsvInputSchema)
    .output(UploadAlumniCsvOutputSchema)
    .mutation(async ({ ctx, input }) => {
      const nims = [...new Set(input.nims)];
      const wisudaBatch = input.wisudaBatch ?? null;
      const uploadedBy = ctx.session.user.id;
      const result = await ctx.db.transaction(async (tx) => {
        // Akun baru menunggu impor selesai, jadi tidak ada NIM yang terlewat.
        await lockAlumniImport(tx, 'impor');
        const updated = await tx
          .update(mahasiswa)
          .set({ status: 'alumni' })
          .where(inArray(mahasiswa.nim, nims))
          .returning({ nim: mahasiswa.nim });
        const registered = new Set(updated.map((row) => row.nim));
        if (registered.size > 0) {
          await tx
            .delete(alumniPending)
            .where(inArray(alumniPending.nim, [...registered]));
        }

        const pending = nims.filter((nim) => !registered.has(nim));
        for (let i = 0; i < pending.length; i += PENDING_BATCH) {
          // eslint-disable-next-line no-await-in-loop
          await tx
            .insert(alumniPending)
            .values(
              pending
                .slice(i, i + PENDING_BATCH)
                .map((nim) => ({ nim, wisudaBatch, uploadedBy })),
            )
            .onConflictDoUpdate({
              target: alumniPending.nim,
              set: { wisudaBatch, uploadedBy },
            });
        }

        await tx.insert(adminAudit).values({
          actorId: uploadedBy,
          action: 'alumni_import',
          entityType: 'mahasiswa',
          entityId: null,
          summary: `Impor alumni${wisudaBatch ? ` ${wisudaBatch}` : ''}: ${registered.size} diperbarui, ${pending.length} menunggu`,
          metadata: {
            total: nims.length,
            updated: registered.size,
            pending: pending.length,
            wisudaBatch,
          },
        });
        return {
          updatedCount: registered.size,
          pendingCount: pending.length,
        };
      });
      return { success: true, ...result };
    }),
});
