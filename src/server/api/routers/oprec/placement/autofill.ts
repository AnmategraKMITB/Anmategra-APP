/** Pengisian keputusan otomatis dari skor. */
import { TRPCError } from '@trpc/server';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { type Decision, planAutofill } from '~/lib/oprec/allocation';
import { effectiveStatus } from '~/lib/oprec/scoring';
import { oprecAssessProcedure } from '~/server/api/trpc';
import {
  application,
  applicationChoice,
  choiceStatusOverride,
  placementDecision,
  recruitment,
  recruitmentDivision,
} from '~/server/db/schema';

import { type AssessAccess } from '../assess-access';
import { logAction } from '../log';
import { type Queryable, notFound } from '../services';
import {
  NOT_FINAL,
  type PlacementDivision,
  PlacementIdInput,
  acceptedByDivision,
  assertManualPlacement,
  id,
  loadPlacementDivisions,
} from './shared';
import { writeDecision } from './writes';

function allowedDivisions(
  access: AssessAccess,
  divisions: PlacementDivision[],
): Set<string> {
  return access.isAdmin
    ? new Set(divisions.map((division) => division.id))
    : new Set(
        divisions
          .filter((division) => access.deciderDivisionIds.has(division.id))
          .map((division) => division.id),
      );
}

type AutofillData = ReturnType<typeof planAutofill> & {
  divisionOf: (choiceId: string) => string;
  labelOf: (divisionId: string) => string;
  quotaOf: (divisionId: string) => number;
};

/** Rencana autofill untuk seluruh pendaftar oprec (semua divisi). */
async function buildAutofillPlan(
  db: Queryable,
  recruitmentId: string,
  overQuota: 'masukkan' | 'tolak',
  staged: boolean,
): Promise<AutofillData> {
  const divisions = await loadPlacementDivisions(db, recruitmentId);
  const rows = await db
    .select({
      id: applicationChoice.id,
      applicationId: applicationChoice.applicationId,
      divisionId: applicationChoice.divisionId,
      rank: applicationChoice.rank,
      origin: applicationChoice.origin,
      computedStatus: applicationChoice.computedStatus,
      score: applicationChoice.score,
      overrideStatus: choiceStatusOverride.status,
      decision: placementDecision.decision,
    })
    .from(applicationChoice)
    .innerJoin(
      recruitmentDivision,
      eq(recruitmentDivision.id, applicationChoice.divisionId),
    )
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
    .where(eq(recruitmentDivision.recruitmentId, recruitmentId))
    .orderBy(asc(applicationChoice.rank));

  const choices = rows.map((row) => ({
    id: row.id,
    applicationId: row.applicationId,
    divisionId: row.divisionId,
    rank: row.rank,
    status: effectiveStatus(
      row.computedStatus,
      row.overrideStatus === null
        ? null
        : {
            status: row.overrideStatus,
            computedStatusAtOverride: null,
            scoreAtOverride: null,
          },
    ),
    score: row.score === null ? null : Number(row.score),
    decision: (row.decision as Decision | null) ?? null,
  }));
  const existing = new Map<string, Decision>();
  for (const row of rows) {
    if (row.decision) existing.set(row.id, row.decision as Decision);
  }
  const quotaByDivision = new Map(
    divisions.map((division) => [division.id, division.quota]),
  );
  const accepted = await acceptedByDivision(db, recruitmentId);
  const plan = planAutofill({
    choices,
    quotaByDivision,
    acceptedByDivision: accepted,
    existing,
    overQuota,
    staged,
  });
  const divisionOfChoice = new Map(
    choices.map((choice) => [choice.id, choice.divisionId]),
  );
  return {
    ...plan,
    divisionOf: (choiceId) => divisionOfChoice.get(choiceId) ?? '',
    labelOf: (divisionId) =>
      divisions.find((division) => division.id === divisionId)?.label ?? '',
    quotaOf: (divisionId) =>
      divisions.find((division) => division.id === divisionId)?.quota ?? 0,
  };
}

export const autofillProcedures = {
  autofillPreview: oprecAssessProcedure
    .input(PlacementIdInput)
    .query(async ({ ctx }) => {
      assertManualPlacement(ctx.recruitment);
      const [tolakPlan, masukPlan] = await Promise.all([
        buildAutofillPlan(
          ctx.db,
          ctx.recruitment.id,
          'tolak',
          ctx.recruitment.stagedPlacement,
        ),
        buildAutofillPlan(
          ctx.db,
          ctx.recruitment.id,
          'masukkan',
          ctx.recruitment.stagedPlacement,
        ),
      ]);
      const allowed = allowedDivisions(
        ctx.assess,
        await loadPlacementDivisions(ctx.db, ctx.recruitment.id),
      );
      const masukCount = new Map(
        masukPlan.perDivision.map((row) => [row.divisionId, row.terima]),
      );
      const divisions = tolakPlan.perDivision
        .filter((row) => allowed.has(row.divisionId))
        .map((row) => {
          const extra = Math.max(
            0,
            (masukCount.get(row.divisionId) ?? 0) - row.terima,
          );
          return {
            divisionId: row.divisionId,
            label: tolakPlan.labelOf(row.divisionId),
            quota: tolakPlan.quotaOf(row.divisionId),
            remaining: row.remaining,
            terima: row.terima,
            tolak: row.tolak,
            dilewati: row.dilewati,
            over: extra,
          };
        });
      return {
        divisions,
        totals: {
          terima: divisions.reduce((sum, row) => sum + row.terima, 0),
          tolak: divisions.reduce((sum, row) => sum + row.tolak, 0),
          dilewati: divisions.reduce((sum, row) => sum + row.dilewati, 0),
          over: divisions.reduce((sum, row) => sum + row.over, 0),
        },
      };
    }),

  autofillCommit: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        overQuota: z.enum(['masukkan', 'tolak']).default('tolak'),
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

        const divisions = await loadPlacementDivisions(tx, ctx.recruitment.id);
        const allowed = allowedDivisions(ctx.assess, divisions);
        const plan = await buildAutofillPlan(
          tx,
          ctx.recruitment.id,
          input.overQuota,
          ctx.recruitment.stagedPlacement,
        );
        const targets = [...plan.terima, ...plan.tolak].filter((choiceId) =>
          allowed.has(plan.divisionOf(choiceId)),
        );
        if (targets.length === 0) return { applied: 0, overQuotaApplied: 0 };

        const rows = await tx
          .select({
            id: applicationChoice.id,
            applicationId: applicationChoice.applicationId,
            divisionId: applicationChoice.divisionId,
            userId: application.userId,
          })
          .from(applicationChoice)
          .innerJoin(
            application,
            eq(application.id, applicationChoice.applicationId),
          )
          .where(inArray(applicationChoice.id, targets));
        const applicationIds = [
          ...new Set(rows.map((row) => row.applicationId)),
        ];
        const allChoices = await tx
          .select({
            id: applicationChoice.id,
            applicationId: applicationChoice.applicationId,
          })
          .from(applicationChoice)
          .where(inArray(applicationChoice.applicationId, applicationIds));
        const siblingsOf = new Map<string, string[]>();
        for (const choice of allChoices) {
          siblingsOf.set(choice.applicationId, [
            ...(siblingsOf.get(choice.applicationId) ?? []),
            choice.id,
          ]);
        }
        const divisionOf = new Map(divisions.map((row) => [row.id, row]));
        const acceptedMap = await acceptedByDivision(tx, ctx.recruitment.id);
        const terimaSet = new Set(plan.terima);

        for (const row of rows) {
          const division = divisionOf.get(row.divisionId);
          if (!division) continue;
          const decision: Decision = terimaSet.has(row.id) ? 'terima' : 'tolak';
          const accepted = acceptedMap.get(division.id) ?? 0;
          const over =
            decision === 'terima' &&
            division.quota > 0 &&
            accepted >= division.quota;
          await writeDecision(tx, {
            choiceId: row.id,
            applicationId: row.applicationId,
            userId: row.userId,
            division,
            decision,
            actorId: ctx.session.user.id,
            overQuotaConfirmed: over,
            siblingChoiceIds: siblingsOf.get(row.applicationId) ?? [row.id],
          });
          if (decision === 'terima') {
            acceptedMap.set(division.id, accepted + 1);
          }
        }

        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'penempatan_autofill',
          entityType: 'recruitment',
          entityId: ctx.recruitment.id,
          detail: {
            terima: plan.terima.length,
            tolak: plan.tolak.length,
            overQuota: input.overQuota,
            overQuotaApplied: plan.overQuotaApplied,
          },
        });

        return {
          applied: rows.length,
          overQuotaApplied: plan.overQuotaApplied,
        };
      });
    }),
};
