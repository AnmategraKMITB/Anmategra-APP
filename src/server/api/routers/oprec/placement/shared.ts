/** Bacaan dan pemeriksaan akses yang dipakai bersama modul penempatan. */
import { TRPCError } from '@trpc/server';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { type Decision } from '~/lib/oprec/allocation';
import {
  type StatusReason,
  effectiveReason,
  effectiveStatus,
} from '~/lib/oprec/scoring';
import {
  application,
  applicationChoice,
  choiceStatusOverride,
  mahasiswa,
  organizationPosition,
  organizationUnit,
  placementDecision,
  recruitmentDivision,
  transferRequest,
  users,
} from '~/server/db/schema';

import { ROOT_DEPTH } from '../../organization/tree';
import { type AssessAccess, canDecideDivision } from '../assess-access';
import { type Queryable } from '../services';

export const id = z.string().min(1);

export type Status = Parameters<typeof effectiveStatus>[0];

export type PlacementDivision = {
  id: string;
  label: string;
  groupLabel: string | null;
  quota: number;
  positionId: string;
  sortOrder: number;
  groupInviteUrl: string | null;
};

/** Divisi oprec beserta kuota posisinya. 0 = tanpa batas. */
export async function loadPlacementDivisions(
  db: Queryable,
  recruitmentId: string,
): Promise<PlacementDivision[]> {
  const parent = alias(organizationUnit, 'placement_parent_unit');
  const rows = await db
    .select({
      id: recruitmentDivision.id,
      label: organizationUnit.name,
      // Divisi yang langsung berada di bawah akar tidak punya bidang.
      groupLabel: sql<string | null>`
        case when ${parent.level} = ${ROOT_DEPTH} then null else ${parent.name} end
      `,
      groupInviteUrl: recruitmentDivision.groupInviteUrl,
      quota: organizationPosition.quota,
      positionId: recruitmentDivision.positionId,
      sortOrder: recruitmentDivision.sortOrder,
    })
    .from(recruitmentDivision)
    .innerJoin(
      organizationUnit,
      eq(organizationUnit.id, recruitmentDivision.unitId),
    )
    .leftJoin(parent, eq(parent.id, organizationUnit.parent_id))
    .innerJoin(
      organizationPosition,
      eq(organizationPosition.id, recruitmentDivision.positionId),
    )
    .where(eq(recruitmentDivision.recruitmentId, recruitmentId))
    .orderBy(asc(recruitmentDivision.sortOrder));
  return rows;
}

export function assertAdmin(access: AssessAccess) {
  if (!access.isAdmin) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Hanya admin oprec yang boleh melakukan tindakan ini.',
    });
  }
}

export function assertDecider(access: AssessAccess, divisionId: string) {
  if (!canDecideDivision(access, divisionId)) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Kamu tidak memegang keputusan untuk divisi itu.',
    });
  }
}

export const NOT_FINAL = 'Penempatan sudah final.';

/**
 * Mode prioritas: selama penempatan berjalan, keputusan hanya ditulis oleh
 * penempatan otomatis. Setelah masa banding, jalur manual dibuka lagi.
 */
export function assertManualPlacement(rec: {
  placementMethod: string;
  placementState: string;
}) {
  if (
    rec.placementMethod === 'prioritas' &&
    rec.placementState === 'berjalan'
  ) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message:
        'Oprec ini memakai penempatan prioritas. Selama penempatan berjalan, keputusan diisi lewat Jalankan penempatan.',
    });
  }
}

/** Pilihan beserta status efektif dan keputusannya. */
export type ChoiceRow = {
  id: string;
  applicationId: string;
  rank: number | null;
  origin: string;
  divisionId: string;
  divisionLabel: string;
  score: number | null;
  status: Status;
  statusReason: StatusReason | null;
  overridden: boolean;
  overrideReason: string | null;
  decision: Decision | null;
  tag: string | null;
  decisionReason: string | null;
  overQuotaConfirmed: boolean;
};

export async function loadChoices(
  db: Queryable,
  applicationIds: string[],
  canSeeSensitive: boolean,
): Promise<Map<string, ChoiceRow[]>> {
  const byApp = new Map<string, ChoiceRow[]>();
  if (applicationIds.length === 0) return byApp;

  const rows = await db
    .select({
      id: applicationChoice.id,
      applicationId: applicationChoice.applicationId,
      rank: applicationChoice.rank,
      origin: applicationChoice.origin,
      divisionId: applicationChoice.divisionId,
      divisionLabel: organizationUnit.name,
      score: applicationChoice.score,
      computedStatus: applicationChoice.computedStatus,
      statusReason: applicationChoice.statusReason,
    })
    .from(applicationChoice)
    .innerJoin(
      recruitmentDivision,
      eq(recruitmentDivision.id, applicationChoice.divisionId),
    )
    .innerJoin(
      organizationUnit,
      eq(organizationUnit.id, recruitmentDivision.unitId),
    )
    .where(inArray(applicationChoice.applicationId, applicationIds))
    .orderBy(asc(applicationChoice.rank), asc(organizationUnit.name));

  const choiceIds = rows.map((row) => row.id);
  if (choiceIds.length === 0) return byApp;

  const [overrides, decisions] = await Promise.all([
    db
      .select()
      .from(choiceStatusOverride)
      .where(
        and(
          inArray(choiceStatusOverride.choiceId, choiceIds),
          isNull(choiceStatusOverride.clearedAt),
        ),
      ),
    db
      .select()
      .from(placementDecision)
      .where(inArray(placementDecision.choiceId, choiceIds)),
  ]);
  const overrideOf = new Map(overrides.map((row) => [row.choiceId, row]));
  const decisionOf = new Map(decisions.map((row) => [row.choiceId, row]));

  for (const row of rows) {
    const override = overrideOf.get(row.id) ?? null;
    const score = row.score === null ? null : Number(row.score);
    const decision = decisionOf.get(row.id) ?? null;
    byApp.set(row.applicationId, [
      ...(byApp.get(row.applicationId) ?? []),
      {
        id: row.id,
        applicationId: row.applicationId,
        rank: row.rank,
        origin: row.origin,
        divisionId: row.divisionId,
        divisionLabel: row.divisionLabel,
        score,
        status: effectiveStatus(
          row.computedStatus,
          override
            ? {
                status: override.status,
                computedStatusAtOverride: override.computedStatusAtOverride,
                scoreAtOverride:
                  override.scoreAtOverride === null
                    ? null
                    : Number(override.scoreAtOverride),
              }
            : null,
        ),
        statusReason: effectiveReason(row.statusReason, override !== null),
        overridden: override !== null,
        overrideReason:
          override && (!override.isSensitive || canSeeSensitive)
            ? override.reason
            : null,
        decision: (decision?.decision) ?? null,
        tag: decision?.tag ?? null,
        decisionReason: decision?.reason ?? null,
        overQuotaConfirmed: decision?.overQuotaConfirmed ?? false,
      },
    ]);
  }
  return byApp;
}

export async function acceptedByDivision(
  db: Queryable,
  recruitmentId: string,
): Promise<Map<string, number>> {
  const rows = await db
    .select({
      divisionId: applicationChoice.divisionId,
      origin: applicationChoice.origin,
      decision: placementDecision.decision,
    })
    .from(placementDecision)
    .innerJoin(
      applicationChoice,
      eq(applicationChoice.id, placementDecision.choiceId),
    )
    .innerJoin(
      recruitmentDivision,
      eq(recruitmentDivision.id, applicationChoice.divisionId),
    )
    .where(
      and(
        eq(recruitmentDivision.recruitmentId, recruitmentId),
        eq(placementDecision.decision, 'terima'),
      ),
    );
  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.origin === 'closerec') continue;
    map.set(row.divisionId, (map.get(row.divisionId) ?? 0) + 1);
  }
  return map;
}

export async function countAcceptedForDivision(
  db: Queryable,
  recruitmentId: string,
  divisionId: string,
  exceptChoiceId?: string,
) {
  const rows = await db
    .select({
      choiceId: placementDecision.choiceId,
      origin: applicationChoice.origin,
      decision: placementDecision.decision,
    })
    .from(placementDecision)
    .innerJoin(
      applicationChoice,
      eq(applicationChoice.id, placementDecision.choiceId),
    )
    .innerJoin(
      recruitmentDivision,
      eq(recruitmentDivision.id, applicationChoice.divisionId),
    )
    .where(
      and(
        eq(recruitmentDivision.recruitmentId, recruitmentId),
        eq(applicationChoice.divisionId, divisionId),
        eq(placementDecision.decision, 'terima'),
      ),
    );
  return rows.filter(
    (row) => row.origin !== 'closerec' && row.choiceId !== exceptChoiceId,
  ).length;
}

export const displayName = sql<
  string | null
>`coalesce(${mahasiswa.nama}, ${users.name})`;

export async function openTransferRows(db: Queryable, recruitmentId: string) {
  const fromUnit = alias(organizationUnit, 'transfer_from_unit');
  const toUnit = alias(organizationUnit, 'transfer_to_unit');
  const fromDivision = alias(recruitmentDivision, 'transfer_from_division');
  const toDivision = alias(recruitmentDivision, 'transfer_to_division');
  return db
    .select({
      id: transferRequest.id,
      applicationId: transferRequest.applicationId,
      fromDivisionId: transferRequest.fromDivisionId,
      fromLabel: fromUnit.name,
      toDivisionId: transferRequest.toDivisionId,
      toLabel: toUnit.name,
      reason: transferRequest.reason,
      status: transferRequest.status,
      requestedAt: transferRequest.created_at,
      name: displayName,
      nim: mahasiswa.nim,
    })
    .from(transferRequest)
    .innerJoin(application, eq(application.id, transferRequest.applicationId))
    .innerJoin(users, eq(users.id, application.userId))
    .leftJoin(mahasiswa, eq(mahasiswa.userId, users.id))
    .innerJoin(
      fromDivision,
      eq(fromDivision.id, transferRequest.fromDivisionId),
    )
    .innerJoin(fromUnit, eq(fromUnit.id, fromDivision.unitId))
    .innerJoin(toDivision, eq(toDivision.id, transferRequest.toDivisionId))
    .innerJoin(toUnit, eq(toUnit.id, toDivision.unitId))
    .where(
      and(
        eq(transferRequest.recruitmentId, recruitmentId),
        eq(transferRequest.status, 'diminta'),
      ),
    )
    .orderBy(asc(transferRequest.created_at));
}

export const PlacementIdInput = z.object({ recruitmentId: id });
