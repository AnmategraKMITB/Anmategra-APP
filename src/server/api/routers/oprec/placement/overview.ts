/** Ikhtisar, daftar pendaftar, daftar diterima, dan jejak penempatan. */
import { TRPCError } from '@trpc/server';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { nextMoves } from '~/lib/lifecycle/define';
import { placementLifecycle } from '~/lib/lifecycle/placement';
import { deriveChoiceStage, planSeats } from '~/lib/oprec/allocation';
import { effectiveStatus } from '~/lib/oprec/scoring';
import { oprecAssessProcedure } from '~/server/api/trpc';
import {
  application,
  applicationChoice,
  choiceStatusOverride,
  mahasiswa,
  placementDecision,
  recruitmentDivision,
  recruitmentLog,
  recruitmentVisibilityOverride,
  recruitmentWave,
  users,
} from '~/server/db/schema';

import { canDecideDivision, canSeeSensitive } from '../assess-access';
import { type Queryable, notFound } from '../services';
import { loadSeatChoices } from './seats';
import {
  type ChoiceRow,
  PlacementIdInput,
  acceptedByDivision,
  assertDecider,
  displayName,
  id,
  loadChoices,
  loadPlacementDivisions,
  openTransferRows,
} from './shared';

function stageMapOf(choices: ChoiceRow[], staged: boolean) {
  return deriveChoiceStage(
    choices.map((choice) => ({
      id: choice.id,
      rank: choice.rank,
      status: choice.status,
      decision: choice.decision,
    })),
    { staged },
  );
}

/** Target divisi yang boleh dilihat seorang Kadiv (baca-saja). */
async function visibleTargetIds(
  db: Queryable,
  recruitmentId: string,
  defaultVisible: boolean,
  viewerDivisionIds: string[],
): Promise<string[]> {
  const divisions = await loadPlacementDivisions(db, recruitmentId);
  const overrides = await db
    .select({
      viewerDivisionId: recruitmentVisibilityOverride.viewerDivisionId,
      targetDivisionId: recruitmentVisibilityOverride.targetDivisionId,
      allowed: recruitmentVisibilityOverride.allowed,
    })
    .from(recruitmentVisibilityOverride)
    .where(eq(recruitmentVisibilityOverride.recruitmentId, recruitmentId));
  const overrideOf = new Map(
    overrides.map((row) => [
      `${row.viewerDivisionId}:${row.targetDivisionId}`,
      row.allowed,
    ]),
  );
  const visible = new Set<string>();
  for (const division of divisions) {
    for (const viewer of viewerDivisionIds) {
      if (viewer === division.id) {
        visible.add(division.id);
        continue;
      }
      const override = overrideOf.get(`${viewer}:${division.id}`);
      if (override ?? defaultVisible) visible.add(division.id);
    }
  }
  return [...visible];
}

export const overviewProcedures = {
  placementOverview: oprecAssessProcedure
    .input(PlacementIdInput)
    .query(async ({ ctx }) => {
      const access = ctx.assess;
      if (!access.isAdmin && access.deciderDivisionIds.size === 0) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Hanya pengambil keputusan yang boleh membuka penempatan.',
        });
      }
      const divisions = await loadPlacementDivisions(
        ctx.db,
        ctx.recruitment.id,
      );
      const allowed = access.isAdmin
        ? divisions
        : divisions.filter((division) =>
            access.deciderDivisionIds.has(division.id),
          );
      const [acceptedMap, choiceRows] = await Promise.all([
        acceptedByDivision(ctx.db, ctx.recruitment.id),
        ctx.db
          .select({
            id: applicationChoice.id,
            applicationId: applicationChoice.applicationId,
            divisionId: applicationChoice.divisionId,
            rank: applicationChoice.rank,
            origin: applicationChoice.origin,
            status: applicationChoice.computedStatus,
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
          .where(eq(recruitmentDivision.recruitmentId, ctx.recruitment.id)),
      ]);

      const byApplication = new Map<string, typeof choiceRows>();
      for (const row of choiceRows) {
        byApplication.set(row.applicationId, [
          ...(byApplication.get(row.applicationId) ?? []),
          row,
        ]);
      }
      const waiting = new Map<string, number>();
      const pending = new Map<string, number>();
      const rankStats = new Map<
        string,
        Map<number, { total: number; pending: number; done: number }>
      >();
      for (const rows of byApplication.values()) {
        const stages = deriveChoiceStage(
          rows.map((row) => ({
            id: row.id,
            rank: row.rank,
            status: effectiveStatus(
              row.status,
              row.overrideStatus === null
                ? null
                : {
                    status: row.overrideStatus,
                    computedStatusAtOverride: null,
                    scoreAtOverride: null,
                  },
            ),
            decision: row.decision ?? null,
          })),
          { staged: ctx.recruitment.stagedPlacement },
        );
        for (const row of rows) {
          const stage = stages.get(row.id)?.stage;
          if (stage === 'menunggu') {
            waiting.set(row.divisionId, (waiting.get(row.divisionId) ?? 0) + 1);
          }
          if (stage === 'aktif' && row.decision === null) {
            pending.set(row.divisionId, (pending.get(row.divisionId) ?? 0) + 1);
          }
          if (row.rank !== null) {
            const perRank =
              rankStats.get(row.divisionId) ??
              new Map<
                number,
                { total: number; pending: number; done: number }
              >();
            const stat = perRank.get(row.rank) ?? {
              total: 0,
              pending: 0,
              done: 0,
            };
            stat.total += 1;
            if (stage === 'aktif' && row.decision === null) stat.pending += 1;
            else if (row.decision !== null || stage === 'tertutup') {
              stat.done += 1;
            }
            perRank.set(row.rank, stat);
            rankStats.set(row.divisionId, perRank);
          }
        }
      }

      const blockers = await openTransferRows(ctx.db, ctx.recruitment.id);
      const state = ctx.recruitment.placementState;

      return {
        name: ctx.recruitment.name,
        maxChoices: ctx.recruitment.maxChoices,
        isAdmin: access.isAdmin,
        method: ctx.recruitment.placementMethod,
        state,
        /** Perpindahan keadaan dari sini, dengan alasan bila belum boleh. */
        moves: nextMoves(placementLifecycle, state, {
          resultsReleased: ctx.recruitment.resultsReleasedAt !== null,
          oprecStatus: ctx.recruitment.status,
        }),
        canFinalize:
          access.isAdmin && state === 'masa_banding' && blockers.length === 0,
        blockers: access.isAdmin
          ? blockers.map((row) => ({
              id: row.id,
              name: row.name,
              fromLabel: row.fromLabel,
              toLabel: row.toLabel,
            }))
          : [],
        divisions: allowed.map((division) => {
          const accepted = acceptedMap.get(division.id) ?? 0;
          const perRank =
            rankStats.get(division.id) ??
            new Map<number, { total: number; pending: number; done: number }>();
          return {
            id: division.id,
            label: division.label,
            groupLabel: division.groupLabel,
            quota: division.quota,
            accepted,
            remaining: division.quota === 0 ? null : division.quota - accepted,
            overQuota: division.quota > 0 && accepted > division.quota,
            waiting: waiting.get(division.id) ?? 0,
            pending: pending.get(division.id) ?? 0,
            canDecide: canDecideDivision(access, division.id),
            ranks: [...perRank.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([rank, stat]) => ({ rank, ...stat })),
          };
        }),
        divisionOptions: divisions.map((division) => ({
          id: division.id,
          label: division.label,
          groupLabel: division.groupLabel,
        })),
        visibility: access.isAdmin
          ? null
          : {
              visibleTargetIds: await visibleTargetIds(
                ctx.db,
                ctx.recruitment.id,
                ctx.recruitment.visibilityDefault,
                [...access.deciderDivisionIds],
              ),
            },
      };
    }),

  placementRows: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        divisionId: id,
        rank: z.number().int().min(1).optional(),
        search: z.string().trim().max(120).optional(),
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(1).max(100).default(25),
      }),
    )
    .query(async ({ ctx, input }) => {
      assertDecider(ctx.assess, input.divisionId);
      const divisions = await loadPlacementDivisions(
        ctx.db,
        ctx.recruitment.id,
      );
      const division = divisions.find((row) => row.id === input.divisionId);
      if (!division) notFound('Divisi itu bukan milik oprec ini.');

      const parts = [
        eq(application.recruitmentId, ctx.recruitment.id),
        exists(
          sql`(select 1 from ${applicationChoice} where ${applicationChoice.applicationId} = ${application.id} and ${applicationChoice.divisionId} = ${input.divisionId}${input.rank === undefined ? sql`` : sql` and ${applicationChoice.rank} = ${input.rank}`})`,
        ),
      ];
      if (input.search) {
        const like = `%${input.search.replace(/[\\%_]/g, '\\$&')}%`;
        parts.push(
          or(
            ilike(mahasiswa.nama, like),
            ilike(users.name, like),
            sql`${mahasiswa.nim}::text like ${like}`,
          )!,
        );
      }
      const where = and(...parts);

      const [{ total } = { total: 0 }] = await ctx.db
        .select({ total: count() })
        .from(application)
        .innerJoin(users, eq(users.id, application.userId))
        .leftJoin(mahasiswa, eq(mahasiswa.userId, users.id))
        .where(where);

      const pageRows = await ctx.db
        .select({
          id: application.id,
          userId: application.userId,
          name: displayName,
          nim: mahasiswa.nim,
          prodi: mahasiswa.jurusan,
          angkatan: mahasiswa.angkatan,
          source: application.source,
          willingToMove: application.willingToMove,
          submittedAt: application.submittedAt,
          waveLabel: recruitmentWave.label,
        })
        .from(application)
        .innerJoin(users, eq(users.id, application.userId))
        .leftJoin(mahasiswa, eq(mahasiswa.userId, users.id))
        .leftJoin(recruitmentWave, eq(recruitmentWave.id, application.waveId))
        .where(where)
        .orderBy(asc(displayName), asc(application.id))
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize);

      const choicesByApp = await loadChoices(
        ctx.db,
        pageRows.map((row) => row.id),
        canSeeSensitive(ctx.assess),
      );
      // Nomor cadangan dihitung dari seluruh oprec, bukan hanya halaman ini.
      const reserveOf = new Map<string, { position: number; tied: boolean }>();
      if (ctx.recruitment.placementMethod === 'manual') {
        const plan = planSeats(
          await loadSeatChoices(ctx.db, ctx.recruitment.id),
          { staged: ctx.recruitment.stagedPlacement },
        );
        for (const { candidates } of plan.values()) {
          for (const { choice, position, tied } of candidates) {
            reserveOf.set(choice.id, { position, tied });
          }
        }
      }

      return {
        total,
        page: input.page,
        pageSize: input.pageSize,
        division: {
          id: division.id,
          label: division.label,
          quota: division.quota,
        },
        rows: pageRows.map((row) => {
          const choices = choicesByApp.get(row.id) ?? [];
          const stages = stageMapOf(choices, ctx.recruitment.stagedPlacement);
          const accepted = choices.find(
            (choice) => choice.decision === 'terima',
          );
          return {
            id: row.id,
            name: row.name,
            nim: row.nim,
            prodi: row.prodi,
            angkatan: row.angkatan,
            source: row.source,
            willingToMove: row.willingToMove,
            submittedAt: row.submittedAt,
            waveLabel: row.waveLabel,
            acceptedElsewhere:
              accepted !== undefined &&
              accepted.divisionId !== input.divisionId,
            choices: choices.map((choice) => {
              const stage = stages.get(choice.id);
              return {
                id: choice.id,
                rank: choice.rank,
                origin: choice.origin,
                divisionId: choice.divisionId,
                label: choice.divisionLabel,
                score: choice.score,
                status: choice.status,
                statusReason: choice.statusReason,
                /** Nomor cadangan di divisinya, atau null bila bukan kandidat. */
                reserve: reserveOf.get(choice.id) ?? null,
                overridden: choice.overridden,
                overrideReason: choice.overrideReason,
                stage: stage?.stage ?? 'tertutup',
                stageReason: stage?.reason ?? 'tidak_lolos',
                decision: choice.decision,
                tag: choice.tag,
                reason: choice.decisionReason,
                overQuotaConfirmed: choice.overQuotaConfirmed,
              };
            }),
          };
        }),
      };
    }),

  placementAccepted: oprecAssessProcedure
    .input(z.object({ recruitmentId: id, divisionId: id }))
    .query(async ({ ctx, input }) => {
      const divisions = await loadPlacementDivisions(
        ctx.db,
        ctx.recruitment.id,
      );
      const division = divisions.find((row) => row.id === input.divisionId);
      if (!division) notFound('Divisi itu bukan milik oprec ini.');
      const visible = ctx.assess.isAdmin
        ? true
        : ctx.assess.deciderDivisionIds.has(division.id) ||
          (
            await visibleTargetIds(
              ctx.db,
              ctx.recruitment.id,
              ctx.recruitment.visibilityDefault,
              [...ctx.assess.deciderDivisionIds],
            )
          ).includes(division.id);
      if (!visible) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Divisi itu tidak boleh kamu lihat.',
        });
      }
      const rows = await ctx.db
        .select({
          applicationId: application.id,
          choiceId: applicationChoice.id,
          origin: applicationChoice.origin,
          name: displayName,
          nim: mahasiswa.nim,
          prodi: mahasiswa.jurusan,
          angkatan: mahasiswa.angkatan,
          decidedAt: placementDecision.decidedAt,
          tag: placementDecision.tag,
        })
        .from(placementDecision)
        .innerJoin(
          applicationChoice,
          eq(applicationChoice.id, placementDecision.choiceId),
        )
        .innerJoin(
          application,
          eq(application.id, applicationChoice.applicationId),
        )
        .innerJoin(users, eq(users.id, application.userId))
        .leftJoin(mahasiswa, eq(mahasiswa.userId, users.id))
        .where(
          and(
            eq(applicationChoice.divisionId, division.id),
            eq(placementDecision.decision, 'terima'),
          ),
        )
        .orderBy(asc(displayName), asc(application.id));
      return {
        division: {
          id: division.id,
          label: division.label,
          groupLabel: division.groupLabel,
          quota: division.quota,
        },
        rows,
      };
    }),

  placementHistory: oprecAssessProcedure
    .input(z.object({ recruitmentId: id, applicationId: id }))
    .query(async ({ ctx, input }) => {
      const [app] = await ctx.db
        .select({ id: application.id })
        .from(application)
        .where(
          and(
            eq(application.id, input.applicationId),
            eq(application.recruitmentId, ctx.recruitment.id),
          ),
        );
      if (!app) notFound('Pendaftar itu bukan milik oprec ini.');
      const choices =
        (await loadChoices(ctx.db, [input.applicationId], true)).get(
          input.applicationId,
        ) ?? [];
      if (
        !ctx.assess.isAdmin &&
        !choices.some((choice) =>
          ctx.assess.deciderDivisionIds.has(choice.divisionId),
        )
      ) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      const rows = await ctx.db
        .select({
          id: recruitmentLog.id,
          action: recruitmentLog.action,
          detail: recruitmentLog.detail,
          createdAt: recruitmentLog.created_at,
          actorName: users.name,
        })
        .from(recruitmentLog)
        .leftJoin(users, eq(users.id, recruitmentLog.actorId))
        .where(
          and(
            eq(recruitmentLog.recruitmentId, ctx.recruitment.id),
            eq(recruitmentLog.entityType, 'application'),
            eq(recruitmentLog.entityId, input.applicationId),
          ),
        )
        .orderBy(desc(recruitmentLog.created_at))
        .limit(200);
      return rows.map((row) => {
        const detail = { ...row.detail };
        if (detail.sensitive === true) {
          delete detail.reason;
          delete detail.note;
          delete detail.sensitive;
        }
        return {
          id: row.id,
          action: row.action,
          detail,
          createdAt: row.createdAt,
          actorName: row.actorName,
        };
      });
    }),
};
