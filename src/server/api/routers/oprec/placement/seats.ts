/** Kursi kosong pada penempatan manual: saran kandidat dan pengisiannya. */
import { TRPCError } from '@trpc/server';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  type SeatChoice,
  type SeatRefusal,
  canReconsider,
  planSeats,
  seatRefusal,
} from '~/lib/oprec/allocation';
import { effectiveReason, effectiveStatus } from '~/lib/oprec/scoring';
import { oprecAssessProcedure } from '~/server/api/trpc';
import {
  application,
  applicationChoice,
  choiceStatusOverride,
  mahasiswa,
  placementDecision,
  recruitmentDivision,
  users,
} from '~/server/db/schema';

import { logAction } from '../log';
import { type Queryable, conflict, notFound } from '../services';
import {
  assertDecider,
  countAcceptedForDivision,
  displayName,
  id,
  loadPlacementDivisions,
} from './shared';
import {
  lockApplication,
  lockUnfinishedPlacement,
  writeDecision,
} from './writes';

/** Semua pilihan satu oprec dalam bentuk masukan modul alokasi. */
export async function loadSeatChoices(
  db: Queryable,
  recruitmentId: string,
): Promise<SeatChoice[]> {
  const rows = await db
    .select({
      id: applicationChoice.id,
      applicationId: applicationChoice.applicationId,
      divisionId: applicationChoice.divisionId,
      rank: applicationChoice.rank,
      origin: applicationChoice.origin,
      computedStatus: applicationChoice.computedStatus,
      statusReason: applicationChoice.statusReason,
      score: applicationChoice.score,
      overrideStatus: choiceStatusOverride.status,
      decision: placementDecision.decision,
      tag: placementDecision.tag,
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
    .where(eq(recruitmentDivision.recruitmentId, recruitmentId));
  return rows.map((row) => {
    const overridden = row.overrideStatus !== null;
    return {
      id: row.id,
      applicationId: row.applicationId,
      divisionId: row.divisionId,
      rank: row.rank,
      origin: row.origin,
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
      statusReason: effectiveReason(row.statusReason, overridden),
      score: row.score === null ? null : Number(row.score),
      decision: row.decision,
      tag: row.tag,
    };
  });
}

const REFUSAL_MESSAGE: Record<SeatRefusal, string> = {
  bukan_pendaftar:
    'Hanya pendaftar yang memilih divisi ini yang bisa disarankan.',
  sudah_diterima: 'Pendaftar ini baru saja diterima di divisi lain.',
  ditolak_pengurus:
    'Pendaftar ini sudah ditolak oleh pengurus, jadi bukan kandidat kursi kosong.',
  tidak_layak: 'Pendaftar ini tidak memenuhi syarat penilaian divisi ini.',
  menunggu_pilihan_sebelumnya:
    'Pilihan ini masih menunggu pilihan sebelumnya diputuskan.',
};

function assertManualMethod(method: string) {
  if (method !== 'manual') {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Pengisian kursi hanya untuk penempatan manual.',
    });
  }
}

export const seatProcedures = {
  /**
   * Kursi kosong satu divisi beserta cadangannya. Null bila panel tidak
   * berlaku: metode prioritas, sudah final, tanpa kuota, atau kuota terisi.
   */
  vacantSeats: oprecAssessProcedure
    .input(z.object({ recruitmentId: id, divisionId: id }))
    .query(async ({ ctx, input }) => {
      assertDecider(ctx.assess, input.divisionId);
      const rec = ctx.recruitment;
      const divisions = await loadPlacementDivisions(ctx.db, rec.id);
      const division = divisions.find((row) => row.id === input.divisionId);
      if (!division) notFound('Divisi itu bukan milik oprec ini.');
      if (
        rec.placementMethod !== 'manual' ||
        rec.placementState === 'final' ||
        division.quota === 0
      ) {
        return null;
      }
      const accepted = await countAcceptedForDivision(
        ctx.db,
        rec.id,
        division.id,
      );
      const remaining = division.quota - accepted;
      if (remaining <= 0) return null;

      const base = { label: division.label, remaining };
      // Tanpa nilai tidak ada urutan yang bisa disarankan.
      if (rec.scoringMode === 'keputusan_langsung') {
        return {
          ...base,
          suggests: false,
          undecided: 0,
          notReady: 0,
          candidates: [],
          rejected: [],
        };
      }

      const plan = planSeats(await loadSeatChoices(ctx.db, rec.id), {
        staged: rec.stagedPlacement,
      });
      const seats = plan.get(division.id) ?? {
        candidates: [],
        rejected: [],
        undecided: 0,
        notReady: 0,
      };
      const applicationIds = [
        ...seats.candidates.map(({ choice }) => choice.applicationId),
        ...seats.rejected.map((choice) => choice.applicationId),
      ];
      const people = applicationIds.length
        ? await ctx.db
            .select({
              id: application.id,
              name: displayName,
              nim: mahasiswa.nim,
            })
            .from(application)
            .innerJoin(users, eq(users.id, application.userId))
            .leftJoin(mahasiswa, eq(mahasiswa.userId, users.id))
            .where(inArray(application.id, applicationIds))
        : [];
      const personOf = new Map(people.map((row) => [row.id, row]));
      const labelOf = new Map(divisions.map((row) => [row.id, row.label]));

      // Divisi lain tempat orang yang sama juga menjadi cadangan.
      const reserveOf = new Map<string, { rank: number; label: string }[]>();
      for (const [divisionId, other] of plan) {
        if (divisionId === division.id) continue;
        for (const { choice } of other.candidates) {
          reserveOf.set(choice.applicationId, [
            ...(reserveOf.get(choice.applicationId) ?? []),
            { rank: choice.rank ?? 0, label: labelOf.get(divisionId) ?? '' },
          ]);
        }
      }

      return {
        ...base,
        suggests: true,
        undecided: seats.undecided,
        notReady: seats.notReady,
        /** Pernah ditolak, tetapi masih memenuhi syarat menjadi cadangan. */
        rejected: seats.rejected.map((choice) => ({
          choiceId: choice.id,
          name: personOf.get(choice.applicationId)?.name ?? null,
          nim: personOf.get(choice.applicationId)?.nim ?? null,
          score: choice.score,
          rank: choice.rank,
        })),
        candidates: seats.candidates.map(({ choice, position, tied }) => ({
          choiceId: choice.id,
          name: personOf.get(choice.applicationId)?.name ?? null,
          nim: personOf.get(choice.applicationId)?.nim ?? null,
          score: choice.score,
          rank: choice.rank,
          position,
          tied,
          /** Pilihan yang lebih tinggi tempat ia juga cadangan. */
          higherReserves: (reserveOf.get(choice.applicationId) ?? [])
            .filter((row) => row.rank < (choice.rank ?? 0))
            // eslint-disable-next-line unicorn/no-array-sort
            .sort((a, b) => a.rank - b.rank)
            .map((row) => row.label),
        })),
      };
    }),

  /**
   * Jadikan lagi cadangan seorang pendaftar yang pernah ditolak. Keputusannya
   * tetap tolak; penandanya saja yang berubah, jadi ia belum diterima.
   */
  seatReconsider: oprecAssessProcedure
    .input(z.object({ recruitmentId: id, choiceId: id }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const rec = await lockUnfinishedPlacement(tx, ctx.recruitment.id);
        assertManualMethod(rec.placementMethod);
        const choices = await loadSeatChoices(tx, rec.id);
        const choice = choices.find((row) => row.id === input.choiceId);
        if (!choice) notFound('Pilihan itu bukan milik oprec ini.');
        assertDecider(ctx.assess, choice.divisionId);
        const siblings = choices.filter(
          (row) => row.applicationId === choice.applicationId,
        );
        if (!canReconsider(choice, siblings, { staged: rec.stagedPlacement })) {
          conflict('Pendaftar ini tidak dapat dipertimbangkan lagi.');
        }
        await tx
          .update(placementDecision)
          .set({ tag: 'melebihi_kuota' })
          .where(eq(placementDecision.choiceId, choice.id));
        await logAction(tx, {
          recruitmentId: rec.id,
          actorId: ctx.session.user.id,
          action: 'dipertimbangkan_lagi',
          entityType: 'application',
          entityId: choice.applicationId,
          detail: { choiceId: choice.id, divisionId: choice.divisionId },
        });
        return { success: true } as const;
      }),
    ),

  /** Terima satu cadangan untuk mengisi kursi kosong; tidak bisa melewati kuota. */
  seatFill: oprecAssessProcedure
    .input(z.object({ recruitmentId: id, choiceId: id }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const rec = await lockUnfinishedPlacement(tx, ctx.recruitment.id);
        assertManualMethod(rec.placementMethod);
        const choices = await loadSeatChoices(tx, rec.id);
        const choice = choices.find((row) => row.id === input.choiceId);
        if (!choice) notFound('Pilihan itu bukan milik oprec ini.');
        const divisions = await loadPlacementDivisions(tx, rec.id);
        const division = divisions.find((row) => row.id === choice.divisionId);
        if (!division) notFound('Divisi pilihan itu tidak ditemukan.');
        assertDecider(ctx.assess, division.id);

        const siblings = choices.filter(
          (row) => row.applicationId === choice.applicationId,
        );
        const refusal = seatRefusal(choice, siblings, {
          staged: rec.stagedPlacement,
        });
        if (refusal) conflict(REFUSAL_MESSAGE[refusal]);

        const accepted = await countAcceptedForDivision(
          tx,
          rec.id,
          division.id,
        );
        if (division.quota === 0 || accepted >= division.quota) {
          conflict(`${division.label} tidak punya kursi kosong lagi.`);
        }

        const app = await lockApplication(tx, rec.id, choice.applicationId);
        await writeDecision(tx, {
          choiceId: choice.id,
          applicationId: choice.applicationId,
          userId: app.userId,
          division,
          decision: 'terima',
          actorId: ctx.session.user.id,
          tag: 'pengisian_kursi',
          siblingChoiceIds: siblings.map((row) => row.id),
        });
        await logAction(tx, {
          recruitmentId: rec.id,
          actorId: ctx.session.user.id,
          action: 'kursi_diisi',
          entityType: 'application',
          entityId: choice.applicationId,
          detail: { choiceId: choice.id, divisionId: division.id },
        });
        return { success: true } as const;
      }),
    ),
};
