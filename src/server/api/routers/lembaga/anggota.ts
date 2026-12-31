/** Anggota lembaga: daftar, tambah, ubah, hapus, urutan, dan pilihan isiannya. */
import { TRPCError } from '@trpc/server';
import { type SQL, and, count, eq, ilike } from 'drizzle-orm';
import { type comboboxDataType } from '~/lib/combobox';
import { lembagaScopedProcedure, protectedProcedure } from '~/server/api/trpc';
import { LembagaScopeInput } from '~/server/api/types/scope';
import { type Prodi } from '~/server/auth';
import {
  events,
  lembaga,
  mahasiswa,
  riwayatOrganisasi,
  users,
} from '~/server/db/schema';

import daftarProdi from '../../../db/kode-program-studi.json';
import {
  AddAnggotaLembagaInputSchema,
  AddAnggotaLembagaOutputSchema,
  AddAnggotaManualLembagaInputSchema,
  GetAllAnggotaLembagaInputSchema,
  GetAllAnggotaLembagaOutputSchema,
  GetAllDivisionOutputSchema,
  GetAllKegiatanDivisionInputSchema,
  GetAllLembagaDivisionInputSchema,
  GetPosisiBidangOptionsInputSchema,
  GetPosisiBidangOptionsOutputSchema,
  RemoveAnggotaLembagaInputSchema,
  RemoveAnggotaLembagaOutputSchema,
  ReorderAnggotaKegiatanInputSchema,
  ReorderAnggotaKegiatanOutputSchema,
  ReorderAnggotaLembagaInputSchema,
  ReorderAnggotaLembagaOutputSchema,
  editAnggotaLembagaInputSchema,
  editAnggotaLembagaOutputSchema,
} from '../../types/lembaga.type';
import {
  addLembagaMember,
  currentLembagaPeriodId,
  editLembagaMember,
  lembagaMemberOf,
  lembagaMembersSq,
  periodMembersSq,
  periodTextOptions,
  removeLembagaMember,
  reorderPeriodMembers,
} from '../organization/membership';
import { isUniqueViolation } from '../organization/services';

export const anggotaProcedures = {
  getAllAnggota: protectedProcedure
    .input(GetAllAnggotaLembagaInputSchema)
    .output(GetAllAnggotaLembagaOutputSchema)
    .query(async ({ ctx, input }) => {
      try {
        const members = await lembagaMembersSq(ctx.db, input.lembagaId);
        const conditions: SQL[] = [];

        if (input.namaOrNim) {
          if (isNaN(Number(input.namaOrNim))) {
            conditions.push(ilike(users.name, `%${input.namaOrNim}%`));
          } else {
            conditions.push(eq(mahasiswa.nim, Number(input.namaOrNim)));
          }
        }

        if (input.divisi) {
          conditions.push(eq(members.division, input.divisi));
        }
        const anggota = await ctx.db
          .select({
            id: users.id,
            nama: users.name,
            nim: mahasiswa.nim,
            divisi: members.division,
            posisi: members.position,
          })
          .from(members)
          .innerJoin(users, eq(members.userId, users.id))
          .innerJoin(mahasiswa, eq(users.id, mahasiswa.userId))
          .where(and(...conditions))
          .orderBy(
            members.index,
            members.division,
            members.position,
            mahasiswa.nim,
            users.name,
          );

        return anggota.map((anggota) => ({
          id: anggota.id,
          nama: anggota.nama ?? 'Tidak Diketahui',
          nim: anggota.nim.toString(),
          divisi: anggota.divisi,
          posisi: anggota.posisi,
        }));
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Gagal mengambil data anggota lembaga.',
        });
      }
    }),

  // Add new anggota to lembaga
  addAnggota: lembagaScopedProcedure
    .input(AddAnggotaLembagaInputSchema)
    .output(AddAnggotaLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const added = await ctx.db.transaction((tx) =>
          addLembagaMember(tx, {
            lembagaId: ctx.lembagaId,
            userId: input.user_id,
            division: input.division ?? '',
            position: input.position ?? '',
            actorId: ctx.session.user.id,
          }),
        );
        if (!added) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: 'Mahasiswa tersebut sudah terdaftar sebagai anggota.',
          });
        }

        return {
          success: true,
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        if (isUniqueViolation(error)) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: 'Mahasiswa tersebut sudah terdaftar sebagai anggota.',
          });
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Gagal menambahkan anggota',
        });
      }
    }),

  addAnggotaManual: lembagaScopedProcedure
    .input(AddAnggotaManualLembagaInputSchema)
    .output(AddAnggotaLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        // Check if user already exists by email (primary identifier)
        const email = `${input.nim}@mahasiswa.itb.ac.id`;
        const existingUser = await ctx.db.query.users.findFirst({
          where: eq(users.email, email),
        });

        if (existingUser) {
          // Name doesn't match
          if (existingUser.name !== input.name) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: `Sudah ada mahasiswa dengan NIM ${input.nim} bernama ${existingUser.name}`,
            });
          }

          // User exists, just add them to the lembaga
          const added = await ctx.db.transaction((tx) =>
            addLembagaMember(tx, {
              lembagaId: ctx.lembagaId,
              userId: existingUser.id,
              division: input.division ?? '',
              position: input.position ?? '',
              actorId: ctx.session.user.id,
            }),
          );
          if (!added) {
            throw new TRPCError({
              code: 'CONFLICT',
              message: 'Mahasiswa tersebut sudah terdaftar sebagai anggota.',
            });
          }

          return { success: true };
        }

        const kodeProdi = parseInt(input.nim.substring(0, 3));
        const jurusan =
          daftarProdi.find((item: Prodi) => item.kode === kodeProdi)?.jurusan ??
          'TPB';

        // asumsi cuma ada angkatan 2000-an
        const angkatan = parseInt(input.nim.substring(3, 5)) + 2000;

        await ctx.db.transaction(async (tx) => {
          const user = await tx
            .insert(users)
            .values({
              name: input.name,
              email: email,
              role: 'mahasiswa',
              emailVerified: null, // Not verified yet
            })
            .returning({ id: users.id });

          await tx.insert(mahasiswa).values({
            userId: user[0]!.id,
            nim: Number(input.nim),
            jurusan: jurusan,
            angkatan: angkatan,
          });

          await addLembagaMember(tx, {
            lembagaId: ctx.lembagaId,
            userId: user[0]!.id,
            division: input.division ?? '',
            position: input.position ?? '',
            actorId: ctx.session.user.id,
          });
        });

        return {
          success: true,
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        if (isUniqueViolation(error)) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: 'Mahasiswa tersebut sudah terdaftar sebagai anggota.',
          });
        }
        // Jangan teruskan error.message mentah ke klien: pesan driver DB bisa
        // memuat nama tabel, kolom, dan nilai.
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Gagal menambahkan anggota secara manual',
        });
      }
    }),

  removeAnggota: lembagaScopedProcedure
    .input(RemoveAnggotaLembagaInputSchema)
    .output(RemoveAnggotaLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      const existingKehimpunan = await lembagaMemberOf(
        ctx.db,
        ctx.lembagaId,
        input.user_id,
      );

      if (!existingKehimpunan) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Anggota tidak ditemukan',
        });
      }

      const lembagaRow = await ctx.db.query.lembaga.findFirst({
        where: eq(lembaga.id, ctx.lembagaId),
        columns: { id: true, name: true, type: true },
      });

      await ctx.db.transaction(async (tx) => {
        await tx.insert(riwayatOrganisasi).values({
          userId: existingKehimpunan.userId,
          lembagaId: ctx.lembagaId,
          lembagaNama: lembagaRow?.name ?? 'Lembaga',
          lembagaTipe: lembagaRow?.type ?? null,
          division: existingKehimpunan.division,
          position: existingKehimpunan.position,
          startedAt: existingKehimpunan.joinedAt ?? new Date(),
          endedAt: new Date(),
          endReason: 'removed',
        });

        await removeLembagaMember(tx, ctx.lembagaId, input.user_id);
      });

      return {
        success: true,
      };
    }),

  editAnggota: lembagaScopedProcedure
    .input(editAnggotaLembagaInputSchema)
    .output(editAnggotaLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const updated = await ctx.db.transaction((tx) =>
          editLembagaMember(tx, {
            lembagaId: ctx.lembagaId,
            userId: input.user_id,
            division: input.division ?? '',
            position: input.position ?? '',
            actorId: ctx.session.user.id,
          }),
        );

        if (!updated) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Anggota tidak ditemukan',
          });
        }

        return {
          success: true,
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Gagal mengedit anggota',
        });
      }
    }),

  getAllLembagaDivision: lembagaScopedProcedure
    .input(GetAllLembagaDivisionInputSchema)
    .output(GetAllDivisionOutputSchema)
    .query(async ({ ctx, input }) => {
      const members = await lembagaMembersSq(ctx.db, ctx.lembagaId);
      const divisionsRaw = await ctx.db
        .select({ division: members.division })
        .from(members);

      const uniqueDivisions = Array.from(
        new Set(divisionsRaw.map((row) => row.division)),
      );

      return { divisions: uniqueDivisions };
    }),

  getAllKegiatanDivision: lembagaScopedProcedure
    .input(GetAllKegiatanDivisionInputSchema)
    .output(GetAllDivisionOutputSchema)
    .query(async ({ ctx, input }) => {
      const orgId = await ctx.db.query.events.findFirst({
        where: eq(events.id, input.event_id),
        columns: { org_id: true },
      });

      if (!orgId) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Event not found' });
      }

      if (orgId.org_id !== ctx.lembagaId) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }

      const members = periodMembersSq(ctx.db, input.event_id);
      const divisionsRaw = await ctx.db
        .select({ division: members.division })
        .from(members);

      const uniqueDivisions = Array.from(
        new Set(divisionsRaw.map((row) => row.division)),
      );

      return { divisions: uniqueDivisions };
    }),

  getPosisiBidangOptions: lembagaScopedProcedure
    .input(GetPosisiBidangOptionsInputSchema)
    .output(GetPosisiBidangOptionsOutputSchema)
    .query(async ({ ctx }) => {
      const options = await periodTextOptions(
        ctx.db,
        await currentLembagaPeriodId(ctx.db, ctx.lembagaId),
      );
      const posisi_list = options.positions.map((position) => ({
        value: position,
        label: position,
      }));
      const bidang_list = options.divisions.map((division) => ({
        value: division,
        label: division,
      }));

      return {
        posisi: posisi_list ?? ([] as comboboxDataType[]),
        bidang: bidang_list ?? ([] as comboboxDataType[]),
      };
    }),

  reorderAnggotaLembaga: lembagaScopedProcedure
    .input(ReorderAnggotaLembagaInputSchema)
    .output(ReorderAnggotaLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const members = await lembagaMembersSq(ctx.db, input.lembagaId);
        const [totalAnggotaResult] = await ctx.db
          .select({ count: count() })
          .from(members);
        const totalAnggota = totalAnggotaResult?.count ?? 0;

        if (input.user_ids.length !== totalAnggota) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Daftar urutan anggota tidak lengkap, harap sertakan semua anggota',
          });
        }

        const periodId = await currentLembagaPeriodId(ctx.db, input.lembagaId);
        if (periodId) {
          await ctx.db.transaction((tx) =>
            reorderPeriodMembers(tx, periodId, input.user_ids),
          );
        }

        return { success: true };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Gagal mengubah urutan anggota',
        });
      }
    }),

  reorderAnggotaKegiatan: lembagaScopedProcedure
    .input(ReorderAnggotaKegiatanInputSchema.and(LembagaScopeInput))
    .output(ReorderAnggotaKegiatanOutputSchema)
    .mutation(async ({ ctx, input }) => {
      const event = await ctx.db.query.events.findFirst({
        where: eq(events.id, input.event_id),
        columns: { org_id: true },
      });

      if (!event) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Kegiatan tidak ditemukan',
        });
      }
      if (event.org_id !== ctx.lembagaId) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message:
            'Anda tidak memiliki izin untuk mengubah urutan anggota kegiatan ini',
        });
      }

      try {
        await ctx.db.transaction((tx) =>
          reorderPeriodMembers(tx, input.event_id, input.user_ids),
        );

        return { success: true };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Gagal mengubah urutan anggota kegiatan',
        });
      }
    }),
};
