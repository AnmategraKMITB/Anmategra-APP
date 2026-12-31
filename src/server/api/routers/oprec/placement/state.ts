/** Tahap penempatan: berjalan, masa banding, dan final. */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { placementLifecycle } from '~/lib/lifecycle/placement';
import { assertMove, transition } from '~/server/api/lifecycle';
import { oprecAssessProcedure } from '~/server/api/trpc';
import { application, recruitment, transferRequest } from '~/server/db/schema';

import { logAction } from '../log';
import {
  FINAL_NOTIFICATION_KIND,
  notifyResultsReleased,
} from '../result-notification';
import { notFound } from '../services';
import {
  acceptedByDivision,
  assertAdmin,
  id,
  loadPlacementDivisions,
  openTransferRows,
} from './shared';
import { moveAcceptance } from './writes';

export const stateProcedures = {
  setPlacementState: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        state: z.enum(['berjalan', 'masa_banding', 'final']),
        resolution: z.enum(['batalkan_semua', 'setujui_semua']).optional(),
        confirmOverQuota: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertAdmin(ctx.assess);
      return ctx.db.transaction(async (tx) => {
        const [rec] = await tx
          .select()
          .from(recruitment)
          .where(eq(recruitment.id, ctx.recruitment.id))
          .for('update');
        if (!rec) notFound('Oprec tidak ditemukan.');
        const current = rec.placementState;
        if (current === input.state) {
          return { success: true, state: current } as const;
        }
        const lifecycleCtx = {
          resultsReleased: rec.resultsReleasedAt !== null,
        };
        assertMove(placementLifecycle, current, input.state, lifecycleCtx);

        const open = await openTransferRows(tx, ctx.recruitment.id);
        if (input.state === 'final' && open.length > 0) {
          if (!input.resolution) {
            return {
              success: false,
              needsResolution: true,
              blockers: open.map((row) => ({
                id: row.id,
                name: row.name,
                fromLabel: row.fromLabel,
                toLabel: row.toLabel,
              })),
            } as const;
          }
          if (input.resolution === 'batalkan_semua') {
            await tx
              .update(transferRequest)
              .set({
                status: 'dibatalkan',
                resolvedBy: ctx.session.user.id,
                resolvedAt: new Date(),
                resolutionNote: 'Dibatalkan saat menetapkan final.',
              })
              .where(
                and(
                  eq(transferRequest.recruitmentId, ctx.recruitment.id),
                  eq(transferRequest.status, 'diminta'),
                ),
              );
          } else {
            const divisions = await loadPlacementDivisions(
              tx,
              ctx.recruitment.id,
            );
            const divisionOf = new Map(divisions.map((row) => [row.id, row]));
            const acceptedMap = await acceptedByDivision(
              tx,
              ctx.recruitment.id,
            );
            const over: {
              requestId: string;
              divisionId: string;
              label: string;
              accepted: number;
              quota: number;
            }[] = [];
            const planned = new Map<string, number>();
            for (const request of open) {
              const target = divisionOf.get(request.toDivisionId);
              if (!target || target.quota === 0) continue;
              const used =
                (acceptedMap.get(target.id) ?? 0) +
                (planned.get(target.id) ?? 0);
              if (used >= target.quota) {
                over.push({
                  requestId: request.id,
                  divisionId: target.id,
                  label: target.label,
                  accepted: used + 1,
                  quota: target.quota,
                });
              }
              planned.set(target.id, (planned.get(target.id) ?? 0) + 1);
            }
            if (over.length > 0 && !input.confirmOverQuota) {
              return {
                success: false,
                needsQuotaConfirm: true,
                overQuota: over,
              } as const;
            }
            for (const request of open) {
              const target = divisionOf.get(request.toDivisionId);
              const [app] = await tx
                .select({ userId: application.userId })
                .from(application)
                .where(
                  and(
                    eq(application.id, request.applicationId),
                    eq(application.recruitmentId, ctx.recruitment.id),
                  ),
                );
              // Yang dilewati di sini ikut dibatalkan di bawah.
              if (!target || !app) continue;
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
              await tx
                .update(transferRequest)
                .set({
                  status: 'disetujui',
                  resolvedBy: ctx.session.user.id,
                  resolvedAt: new Date(),
                  resolutionNote: 'Disetujui saat menetapkan final.',
                })
                .where(eq(transferRequest.id, request.id));
            }
          }
        }

        if (input.state !== 'masa_banding') {
          await tx
            .update(transferRequest)
            .set({
              status: 'dibatalkan',
              resolvedBy: ctx.session.user.id,
              resolvedAt: new Date(),
              resolutionNote:
                'Dibatalkan karena penempatan keluar dari masa banding.',
            })
            .where(
              and(
                eq(transferRequest.recruitmentId, ctx.recruitment.id),
                eq(transferRequest.status, 'diminta'),
              ),
            );
        }

        await transition(tx, placementLifecycle, {
          table: recruitment,
          column: recruitment.placementState,
          where: eq(recruitment.id, ctx.recruitment.id),
          from: current,
          to: input.state,
          ctx: lifecycleCtx,
        });

        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'tahap_penempatan',
          entityType: 'recruitment',
          entityId: ctx.recruitment.id,
          detail: {
            from: current,
            to: input.state,
            resolution: input.resolution ?? null,
          },
        });

        if (input.state === 'final' && rec.resultsReleasedAt !== null) {
          await notifyResultsReleased(
            tx,
            { id: rec.id, name: rec.name, formId: rec.formId },
            FINAL_NOTIFICATION_KIND,
          );
        }

        return { success: true, state: input.state } as const;
      });
    }),
};
