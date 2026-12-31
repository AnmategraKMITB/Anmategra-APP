/** Permintaan pindah divisi selama masa banding. */
import { TRPCError } from '@trpc/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { transferLifecycle } from '~/lib/lifecycle/transfer';
import { assertMove, transition } from '~/server/api/lifecycle';
import { oprecAssessProcedure } from '~/server/api/trpc';
import { transferRequest } from '~/server/db/schema';

import { logAction } from '../log';
import { conflict, notFound } from '../services';
import {
  PlacementIdInput,
  assertDecider,
  countAcceptedForDivision,
  id,
  loadChoices,
  loadPlacementDivisions,
  openTransferRows,
} from './shared';
import {
  lockAppealPlacement,
  lockApplication,
  lockPlacement,
  moveAcceptance,
} from './writes';

export const transferProcedures = {
  transferRequest: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        applicationId: id,
        toDivisionId: id,
        reason: z.string().trim().min(1).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        await lockAppealPlacement(
          tx,
          ctx.recruitment.id,
          'Permintaan pindah hanya dibuka selama masa banding.',
        );
        await lockApplication(tx, ctx.recruitment.id, input.applicationId);
        const choices =
          (await loadChoices(tx, [input.applicationId], true)).get(
            input.applicationId,
          ) ?? [];
        const accepted = choices.find((choice) => choice.decision === 'terima');
        if (!accepted) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Pendaftar ini belum diterima di divisi mana pun.',
          });
        }
        assertDecider(ctx.assess, accepted.divisionId);
        const divisions = await loadPlacementDivisions(tx, ctx.recruitment.id);
        const target = divisions.find((row) => row.id === input.toDivisionId);
        if (!target) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Divisi tujuan itu bukan milik oprec ini.',
          });
        }
        if (target.id === accepted.divisionId) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Divisi tujuan sama dengan divisi asal.',
          });
        }
        const [duplicate] = await tx
          .select({ id: transferRequest.id })
          .from(transferRequest)
          .where(
            and(
              eq(transferRequest.applicationId, input.applicationId),
              eq(transferRequest.status, 'diminta'),
            ),
          );
        if (duplicate) conflict('Sudah ada permintaan pindah yang terbuka.');
        const [row] = await tx
          .insert(transferRequest)
          .values({
            recruitmentId: ctx.recruitment.id,
            applicationId: input.applicationId,
            fromDivisionId: accepted.divisionId,
            toDivisionId: target.id,
            reason: input.reason,
            requestedBy: ctx.session.user.id,
          })
          .returning({ id: transferRequest.id });
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'pindah_diminta',
          entityType: 'application',
          entityId: input.applicationId,
          detail: {
            requestId: row!.id,
            fromDivisionId: accepted.divisionId,
            toDivisionId: target.id,
            reason: input.reason,
            sensitive: true,
          },
        });
        return { id: row!.id };
      });
    }),

  transferResolve: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        requestId: id,
        resolution: z.enum(['setuju', 'tolak']),
        note: z.string().trim().max(2000).optional(),
        confirmOverQuota: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        await lockPlacement(tx, ctx.recruitment.id);
        const [request] = await tx
          .select()
          .from(transferRequest)
          .where(
            and(
              eq(transferRequest.id, input.requestId),
              eq(transferRequest.recruitmentId, ctx.recruitment.id),
            ),
          )
          .for('update');
        if (!request) notFound('Permintaan pindah itu tidak ditemukan.');
        assertMove(
          transferLifecycle,
          request.status,
          input.resolution === 'setuju' ? 'disetujui' : 'ditolak',
          undefined,
        );
        assertDecider(ctx.assess, request.toDivisionId);
        if (input.resolution === 'tolak') {
          await transition(tx, transferLifecycle, {
            table: transferRequest,
            column: transferRequest.status,
            where: eq(transferRequest.id, request.id),
            from: request.status,
            to: 'ditolak',
            ctx: undefined,
            set: {
              resolvedBy: ctx.session.user.id,
              resolvedAt: new Date(),
              resolutionNote: input.note ?? null,
            },
          });
          await logAction(tx, {
            recruitmentId: ctx.recruitment.id,
            actorId: ctx.session.user.id,
            action: 'pindah_diputuskan',
            entityType: 'application',
            entityId: request.applicationId,
            detail: { requestId: request.id, resolution: 'tolak' },
          });
          return { success: true, needsQuotaConfirm: false } as const;
        }

        const divisions = await loadPlacementDivisions(tx, ctx.recruitment.id);
        const target = divisions.find((row) => row.id === request.toDivisionId);
        if (!target) notFound('Divisi tujuan permintaan tidak ditemukan.');
        const app = await lockApplication(
          tx,
          ctx.recruitment.id,
          request.applicationId,
        );
        const accepted = await countAcceptedForDivision(
          tx,
          ctx.recruitment.id,
          target.id,
        );
        const over = target.quota > 0 && accepted >= target.quota;
        if (over && !input.confirmOverQuota) {
          return {
            success: false,
            needsQuotaConfirm: true,
            accepted,
            quota: target.quota,
          } as const;
        }

        await moveAcceptance(tx, {
          recruitmentId: ctx.recruitment.id,
          applicationId: request.applicationId,
          userId: app.userId,
          fromDivisionId: request.fromDivisionId,
          to: target,
          actorId: ctx.session.user.id,
          reason: request.reason,
          tag: 'pindahan',
        });
        // Bukan `transition`: moveAcceptance baru saja menutup semua permintaan
        // terbuka pendaftar ini, termasuk yang ini. Perpindahannya sudah
        // diperiksa di atas, di bawah kunci baris.
        await tx
          .update(transferRequest)
          .set({
            status: 'disetujui',
            resolvedBy: ctx.session.user.id,
            resolvedAt: new Date(),
            resolutionNote: input.note ?? null,
          })
          .where(eq(transferRequest.id, request.id));
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'pindah_diputuskan',
          entityType: 'application',
          entityId: request.applicationId,
          detail: {
            requestId: request.id,
            resolution: 'setuju',
            toDivisionId: target.id,
            overQuota: over,
          },
        });
        return { success: true, needsQuotaConfirm: false } as const;
      });
    }),

  transferCancel: oprecAssessProcedure
    .input(z.object({ recruitmentId: id, requestId: id }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        await lockPlacement(tx, ctx.recruitment.id);
        const [request] = await tx
          .select()
          .from(transferRequest)
          .where(
            and(
              eq(transferRequest.id, input.requestId),
              eq(transferRequest.recruitmentId, ctx.recruitment.id),
            ),
          )
          .for('update');
        if (!request) notFound('Permintaan pindah itu tidak ditemukan.');
        assertMove(transferLifecycle, request.status, 'dibatalkan', undefined);
        if (
          !ctx.assess.isAdmin &&
          request.requestedBy !== ctx.session.user.id
        ) {
          throw new TRPCError({ code: 'FORBIDDEN' });
        }
        await transition(tx, transferLifecycle, {
          table: transferRequest,
          column: transferRequest.status,
          where: eq(transferRequest.id, request.id),
          from: request.status,
          to: 'dibatalkan',
          ctx: undefined,
          set: {
            resolvedBy: ctx.session.user.id,
            resolvedAt: new Date(),
          },
        });
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'pindah_dibatalkan',
          entityType: 'application',
          entityId: request.applicationId,
          detail: { requestId: request.id },
        });
        return { success: true } as const;
      });
    }),

  transferInbox: oprecAssessProcedure
    .input(PlacementIdInput)
    .query(async ({ ctx }) => {
      const rows = await openTransferRows(ctx.db, ctx.recruitment.id);
      return rows
        .filter(
          (row) =>
            ctx.assess.isAdmin ||
            ctx.assess.deciderDivisionIds.has(row.toDivisionId),
        )
        .map((row) => ({
          ...row,
          canResolve:
            ctx.assess.isAdmin ||
            ctx.assess.deciderDivisionIds.has(row.toDivisionId),
          canCancel: ctx.assess.isAdmin,
        }));
    }),
};
