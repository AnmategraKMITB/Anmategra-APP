/** Keputusan per pilihan: terima atau tolak, banding, dan pindah langsung. */
import { TRPCError } from '@trpc/server';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { type Decision, deriveChoiceStage } from '~/lib/oprec/allocation';
import { effectiveStatus } from '~/lib/oprec/scoring';
import { oprecAssessProcedure } from '~/server/api/trpc';
import {
  application,
  applicationChoice,
  choiceStatusOverride,
  placement,
  placementDecision,
  recruitment,
  recruitmentDivision,
} from '~/server/db/schema';

import { logAction } from '../log';
import { type Queryable, conflict, notFound, pgCode } from '../services';
import {
  NOT_FINAL,
  type PlacementDivision,
  type Status,
  assertAdmin,
  assertDecider,
  assertManualPlacement,
  countAcceptedForDivision,
  id,
  loadChoices,
  loadPlacementDivisions,
} from './shared';
import { lockApplication, moveAcceptance, writeDecision } from './writes';

type DecisionChoice = {
  applicationId: string;
  userId: string;
  division: PlacementDivision;
  status: Status;
  decision: { choiceId: string; decision: Decision } | null;
  siblings: {
    id: string;
    rank: number | null;
    status: Status;
    decision: Decision | null;
  }[];
};

async function loadChoiceForDecision(
  db: Queryable,
  recruitmentId: string,
  choiceId: string,
): Promise<DecisionChoice> {
  const divisions = await loadPlacementDivisions(db, recruitmentId);
  const divisionOf = new Map(divisions.map((row) => [row.id, row]));

  const [row] = await db
    .select({
      choiceId: applicationChoice.id,
      applicationId: applicationChoice.applicationId,
      divisionId: applicationChoice.divisionId,
      rank: applicationChoice.rank,
      status: applicationChoice.computedStatus,
      userId: application.userId,
    })
    .from(applicationChoice)
    .innerJoin(application, eq(application.id, applicationChoice.applicationId))
    .innerJoin(
      recruitmentDivision,
      eq(recruitmentDivision.id, applicationChoice.divisionId),
    )
    .where(
      and(
        eq(applicationChoice.id, choiceId),
        eq(recruitmentDivision.recruitmentId, recruitmentId),
      ),
    );
  if (!row) notFound('Pilihan itu bukan milik oprec ini.');
  const division = divisionOf.get(row.divisionId);
  if (!division) notFound('Divisi pilihan itu tidak ditemukan.');

  const siblingRows = await db
    .select({
      id: applicationChoice.id,
      rank: applicationChoice.rank,
      status: applicationChoice.computedStatus,
      overrideStatus: choiceStatusOverride.status,
      decision: placementDecision.decision,
    })
    .from(applicationChoice)
    .leftJoin(
      choiceStatusOverride,
      and(
        eq(choiceStatusOverride.choiceId, applicationChoice.id),
        isNull(choiceStatusOverride.clearedAt),
      ),
    )
    .leftJoin(
      placementDecision,
      eq(placementDecision.choiceId, applicationChoice.id),
    )
    .where(eq(applicationChoice.applicationId, row.applicationId));

  const siblings = siblingRows.map((sibling) => ({
    id: sibling.id,
    rank: sibling.rank,
    status: effectiveStatus(
      sibling.status as Status,
      sibling.overrideStatus === null
        ? null
        : {
            status: sibling.overrideStatus,
            computedStatusAtOverride: null,
            scoreAtOverride: null,
          },
    ),
    decision: (sibling.decision as Decision | null) ?? null,
  }));
  const found = siblings.find((sibling) => sibling.id === choiceId);

  return {
    applicationId: row.applicationId,
    userId: row.userId,
    division,
    status: found?.status ?? null,
    decision: found?.decision ? { choiceId, decision: found.decision } : null,
    siblings,
  };
}

/** Apakah pendaftar sudah diterima di salah satu divisi. */
async function hasAcceptance(db: Queryable, applicationId: string) {
  const [row] = await db
    .select({ id: placementDecision.choiceId })
    .from(placementDecision)
    .innerJoin(
      applicationChoice,
      eq(applicationChoice.id, placementDecision.choiceId),
    )
    .where(
      and(
        eq(applicationChoice.applicationId, applicationId),
        eq(placementDecision.decision, 'terima'),
      ),
    )
    .limit(1);
  return row !== undefined;
}

export const decisionProcedures = {
  decide: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        choiceId: id,
        decision: z.enum(['terima', 'tolak']),
        reason: z.string().trim().max(2000).optional(),
        confirmOverQuota: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.recruitment.placementState === 'final') {
        throw new TRPCError({ code: 'FORBIDDEN', message: NOT_FINAL });
      }
      return ctx.db.transaction(async (tx) => {
        const [locked] = await tx
          .select({
            id: recruitment.id,
            placementMethod: recruitment.placementMethod,
            placementState: recruitment.placementState,
          })
          .from(recruitment)
          .where(eq(recruitment.id, ctx.recruitment.id))
          .for('update');
        if (!locked) notFound('Oprec tidak ditemukan.');
        assertManualPlacement(locked);

        const loaded = await loadChoiceForDecision(
          tx,
          ctx.recruitment.id,
          input.choiceId,
        );
        assertDecider(ctx.assess, loaded.division.id);
        const stages = deriveChoiceStage(
          loaded.siblings.map((choice) => ({
            id: choice.id,
            rank: choice.rank,
            status: choice.status,
            decision: choice.decision,
          })),
          { staged: ctx.recruitment.stagedPlacement },
        );
        const stage = stages.get(input.choiceId)?.stage ?? 'tertutup';
        if (stage === 'tertutup') {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Pilihan ini sudah tertutup: sebelumnya sudah ada keputusan terima atau pilihan ini sudah ditolak.',
          });
        }
        if (stage !== 'aktif') {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Pilihan ini masih menunggu pilihan sebelumnya diputuskan.',
          });
        }

        const existingAccepted =
          loaded.decision?.decision === 'terima' &&
          loaded.decision.choiceId === input.choiceId;
        let overQuotaConfirmed = false;
        if (input.decision === 'terima' && !existingAccepted) {
          const accepted = await countAcceptedForDivision(
            tx,
            ctx.recruitment.id,
            loaded.division.id,
            input.choiceId,
          );
          if (
            loaded.division.quota > 0 &&
            accepted >= loaded.division.quota &&
            !input.confirmOverQuota
          ) {
            return {
              success: false,
              needsQuotaConfirm: true,
              accepted,
              quota: loaded.division.quota,
            } as const;
          }
          overQuotaConfirmed =
            loaded.division.quota > 0 && accepted >= loaded.division.quota;
        }

        if (input.decision === 'terima') {
          await tx.delete(placement).where(
            inArray(
              placement.applicationChoiceId,
              loaded.siblings.map((choice) => choice.id),
            ),
          );
          try {
            await tx.insert(placement).values({
              positionId: loaded.division.positionId,
              userId: loaded.userId,
              source: 'oprec',
              applicationChoiceId: input.choiceId,
              createdBy: ctx.session.user.id,
              note: input.reason ?? null,
            });
          } catch (error) {
            if (pgCode(error) === '23505') {
              conflict(
                'Orang ini sudah menempati posisi tersebut di organogram periode ini.',
              );
            }
            throw error;
          }
        } else {
          await tx
            .delete(placement)
            .where(eq(placement.applicationChoiceId, input.choiceId));
        }

        await tx
          .insert(placementDecision)
          .values({
            choiceId: input.choiceId,
            decision: input.decision,
            decidedBy: ctx.session.user.id,
            reason: input.reason ?? null,
            overQuotaConfirmed,
          })
          .onConflictDoUpdate({
            target: placementDecision.choiceId,
            set: {
              decision: input.decision,
              decidedBy: ctx.session.user.id,
              reason: input.reason ?? null,
              tag: null,
              overQuotaConfirmed,
            },
          });

        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'keputusan_penempatan',
          entityType: 'application',
          entityId: loaded.applicationId,
          detail: {
            choiceId: input.choiceId,
            divisionId: loaded.division.id,
            decision: input.decision,
            overQuota: overQuotaConfirmed,
          },
        });

        return {
          success: true,
          needsQuotaConfirm: false,
          accepted: 0,
          quota: loaded.division.quota,
        } as const;
      });
    }),

  appealAccept: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        choiceId: id,
        reason: z.string().trim().min(1).max(2000),
        confirmOverQuota: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.recruitment.placementState !== 'masa_banding') {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Banding hanya dibuka selama masa banding.',
        });
      }
      return ctx.db.transaction(async (tx) => {
        const loaded = await loadChoiceForDecision(
          tx,
          ctx.recruitment.id,
          input.choiceId,
        );
        assertDecider(ctx.assess, loaded.division.id);
        if (
          loaded.decision?.decision !== 'tolak' &&
          loaded.status !== 'tidak_lolos'
        ) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Hanya pilihan yang sudah ditolak yang bisa diterima lewat banding.',
          });
        }
        // Kunci dulu, baru baca: dua divisi bisa menerima banding orang yang
        // sama pada saat bersamaan.
        await lockApplication(tx, ctx.recruitment.id, loaded.applicationId);
        if (await hasAcceptance(tx, loaded.applicationId)) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Pendaftar ini sudah diterima. Untuk mengganti divisinya, gunakan permintaan pindah.',
          });
        }
        const accepted = await countAcceptedForDivision(
          tx,
          ctx.recruitment.id,
          loaded.division.id,
          input.choiceId,
        );
        const over =
          loaded.division.quota > 0 && accepted >= loaded.division.quota;
        if (over && !input.confirmOverQuota) {
          return {
            success: false,
            needsQuotaConfirm: true,
            accepted,
            quota: loaded.division.quota,
          } as const;
        }
        await writeDecision(tx, {
          choiceId: input.choiceId,
          applicationId: loaded.applicationId,
          userId: loaded.userId,
          division: loaded.division,
          decision: 'terima',
          actorId: ctx.session.user.id,
          reason: input.reason,
          tag: 'lewat_banding',
          overQuotaConfirmed: over,
          siblingChoiceIds: loaded.siblings.map((row) => row.id),
        });
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'banding_diterima',
          entityType: 'application',
          entityId: loaded.applicationId,
          detail: {
            choiceId: input.choiceId,
            divisionId: loaded.division.id,
            reason: input.reason,
            sensitive: true,
          },
        });
        return { success: true, needsQuotaConfirm: false } as const;
      });
    }),

  directMove: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        applicationId: id,
        toDivisionId: id,
        reason: z.string().trim().min(1).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertAdmin(ctx.assess);
      if (ctx.recruitment.placementState === 'final') {
        throw new TRPCError({ code: 'FORBIDDEN', message: NOT_FINAL });
      }
      assertManualPlacement(ctx.recruitment);
      return ctx.db.transaction(async (tx) => {
        const [app] = await tx
          .select({
            userId: application.userId,
            willingToMove: application.willingToMove,
          })
          .from(application)
          .where(
            and(
              eq(application.id, input.applicationId),
              eq(application.recruitmentId, ctx.recruitment.id),
            ),
          )
          .for('update');
        if (!app) notFound('Pendaftar itu bukan milik oprec ini.');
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
            message: 'Pendaftar sudah diterima di divisi itu.',
          });
        }
        const outsideChoices = !choices.some(
          (choice) => choice.divisionId === target.id,
        );
        await moveAcceptance(tx, {
          recruitmentId: ctx.recruitment.id,
          applicationId: input.applicationId,
          userId: app.userId,
          fromDivisionId: accepted.divisionId,
          to: target,
          actorId: ctx.session.user.id,
          reason: input.reason,
          tag: outsideChoices ? 'di_luar_pilihan' : 'pindahan',
        });
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'pindah_langsung',
          entityType: 'application',
          entityId: input.applicationId,
          detail: {
            fromDivisionId: accepted.divisionId,
            toDivisionId: target.id,
            outsideChoices,
            reason: input.reason,
            sensitive: true,
          },
        });
        return { success: true } as const;
      });
    }),
};
