/** Pengisian keputusan otomatis dari skor. */
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { type Decision, planAutofill } from '~/lib/oprec/allocation';
import { oprecAssessProcedure } from '~/server/api/trpc';
import { application, applicationChoice } from '~/server/db/schema';

import { type AssessAccess } from '../assess-access';
import { logAction } from '../log';
import { type Queryable } from '../services';
import { loadSeatChoices } from './seats';
import {
  type PlacementDivision,
  PlacementIdInput,
  acceptedByDivision,
  assertManualPlacement,
  id,
  loadPlacementDivisions,
} from './shared';
import { lockUnfinishedPlacement, writeDecision } from './writes';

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
  const choices = await loadSeatChoices(db, recruitmentId);
  const existing = new Map<string, Decision>();
  for (const row of choices) {
    if (row.decision) existing.set(row.id, row.decision);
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
            /** Kursi yang tetap kosong setelah diterapkan; null = tanpa batas. */
            empty: row.remaining === null ? null : row.remaining - row.terima,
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
      return ctx.db.transaction(async (tx) => {
        const locked = await lockUnfinishedPlacement(tx, ctx.recruitment.id);
        assertManualPlacement(locked);

        const divisions = await loadPlacementDivisions(tx, ctx.recruitment.id);
        const allowed = allowedDivisions(ctx.assess, divisions);
        const plan = await buildAutofillPlan(
          tx,
          ctx.recruitment.id,
          input.overQuota,
          locked.stagedPlacement,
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
        const quotaOnly = new Set(plan.melebihiKuota);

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
            tag: quotaOnly.has(row.id) ? 'melebihi_kuota' : null,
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
