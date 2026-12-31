/** Penulisan keputusan dan organogram yang dipakai lebih dari satu modul. */
import { TRPCError } from '@trpc/server';
import { and, eq, inArray } from 'drizzle-orm';
import { type Decision } from '~/lib/oprec/allocation';
import { placementLockReason } from '~/lib/oprec/placement-lock';
import {
  type DecisionTag,
  application,
  applicationChoice,
  placement,
  placementDecision,
  recruitment,
  transferRequest,
} from '~/server/db/schema';

import { type Tx } from '../../form/services';
import { conflict, countApplications, notFound, pgCode } from '../services';
import { NOT_FINAL, type PlacementDivision } from './shared';

/**
 * Kunci baris oprec sebelum menulis penempatan, lalu baca keadaannya. Nilai
 * dari middleware dibaca sebelum transaksi, jadi bisa sudah basi.
 *
 * Urutan kunci semua mutasi penempatan: oprec, permintaan pindah, pendaftar.
 */
export async function lockPlacement(tx: Tx, recruitmentId: string) {
  const [rec] = await tx
    .select()
    .from(recruitment)
    .where(eq(recruitment.id, recruitmentId))
    .for('update');
  if (!rec) notFound('Oprec tidak ditemukan.');
  return rec;
}

/** Tolak selama pendaftaran belum ditutup dan belum ada pendaftar (#346). */
export async function assertPlacementUnlocked(
  tx: Tx,
  rec: Pick<typeof recruitment.$inferSelect, 'id' | 'status'>,
) {
  const reason = placementLockReason(
    rec.status,
    await countApplications(tx, rec.id),
  );
  if (reason) throw new TRPCError({ code: 'FORBIDDEN', message: reason });
}

/**
 * `lockPlacement` untuk mutasi yang butuh penempatan sudah terbuka dan belum
 * final.
 */
export async function lockUnfinishedPlacement(tx: Tx, recruitmentId: string) {
  const rec = await lockPlacement(tx, recruitmentId);
  if (rec.placementState === 'final') {
    throw new TRPCError({ code: 'FORBIDDEN', message: NOT_FINAL });
  }
  await assertPlacementUnlocked(tx, rec);
  return rec;
}

/** `lockPlacement` untuk mutasi yang hanya dibuka selama masa banding. */
export async function lockAppealPlacement(
  tx: Tx,
  recruitmentId: string,
  closedMessage: string,
) {
  const rec = await lockPlacement(tx, recruitmentId);
  if (rec.placementState !== 'masa_banding') {
    throw new TRPCError({ code: 'BAD_REQUEST', message: closedMessage });
  }
  return rec;
}

/** Kunci pendaftar, sekaligus memastikan ia memang milik oprec ini. */
export async function lockApplication(
  tx: Tx,
  recruitmentId: string,
  applicationId: string,
) {
  const [app] = await tx
    .select({ userId: application.userId })
    .from(application)
    .where(
      and(
        eq(application.id, applicationId),
        eq(application.recruitmentId, recruitmentId),
      ),
    )
    .for('update');
  if (!app) notFound('Pendaftar itu bukan milik oprec ini.');
  return app;
}

/** Pindahkan penerimaan ke divisi lain, dipakai pindah langsung dan persetujuan. */
export async function moveAcceptance(
  tx: Tx,
  args: {
    recruitmentId: string;
    applicationId: string;
    userId: string;
    fromDivisionId: string;
    to: PlacementDivision;
    actorId: string;
    reason: string;
    tag: 'pindahan' | 'di_luar_pilihan';
  },
) {
  const existing = await tx
    .select({
      id: applicationChoice.id,
      divisionId: applicationChoice.divisionId,
    })
    .from(applicationChoice)
    .where(eq(applicationChoice.applicationId, args.applicationId));
  let target = existing.find((row) => row.divisionId === args.to.id);

  if (!target) {
    const [created] = await tx
      .insert(applicationChoice)
      .values({
        applicationId: args.applicationId,
        divisionId: args.to.id,
        rank: null,
        origin: 'dialihkan',
      })
      .returning({ id: applicationChoice.id });
    target = { id: created!.id, divisionId: args.to.id };
  }

  const fromChoice = existing.find(
    (row) => row.divisionId === args.fromDivisionId,
  );
  if (fromChoice) {
    await tx
      .update(placementDecision)
      .set({
        decision: 'tolak',
        tag: null,
        reason: args.reason,
        overQuotaConfirmed: false,
      })
      .where(eq(placementDecision.choiceId, fromChoice.id));
    await tx
      .delete(placement)
      .where(eq(placement.applicationChoiceId, fromChoice.id));
  }

  await tx
    .insert(placementDecision)
    .values({
      choiceId: target.id,
      decision: 'terima',
      decidedBy: args.actorId,
      tag: args.tag,
      reason: args.reason,
    })
    .onConflictDoUpdate({
      target: placementDecision.choiceId,
      set: {
        decision: 'terima',
        decidedBy: args.actorId,
        tag: args.tag,
        reason: args.reason,
        overQuotaConfirmed: false,
      },
    });

  const [existingPlacement] = await tx
    .select({ id: placement.id })
    .from(placement)
    .where(
      and(
        eq(placement.positionId, args.to.positionId),
        eq(placement.userId, args.userId),
      ),
    );
  if (existingPlacement) {
    conflict(
      'Orang ini sudah menempati posisi tujuan di organogram periode ini.',
    );
  }
  await tx.insert(placement).values({
    positionId: args.to.positionId,
    userId: args.userId,
    source: 'oprec',
    applicationChoiceId: target.id,
    createdBy: args.actorId,
    note: args.reason,
  });

  await tx
    .update(transferRequest)
    .set({
      status: 'dibatalkan',
      resolvedBy: args.actorId,
      resolvedAt: new Date(),
      resolutionNote: 'Dipindahkan lewat jalur lain.',
    })
    .where(
      and(
        eq(transferRequest.applicationId, args.applicationId),
        eq(transferRequest.status, 'diminta'),
      ),
    );

  return target.id;
}

/** Tulis keputusan + placement yang mengikutinya. */
export async function writeDecision(
  tx: Tx,
  args: {
    choiceId: string;
    applicationId: string;
    userId: string;
    division: PlacementDivision;
    decision: Decision;
    actorId: string;
    reason?: string | null;
    tag?: DecisionTag | null;
    overQuotaConfirmed?: boolean;
    siblingChoiceIds: string[];
    source?: 'oprec' | 'closerec';
  },
) {
  if (args.decision === 'terima') {
    await tx
      .delete(placement)
      .where(inArray(placement.applicationChoiceId, args.siblingChoiceIds));
    try {
      await tx.insert(placement).values({
        positionId: args.division.positionId,
        userId: args.userId,
        source: args.source ?? 'oprec',
        applicationChoiceId: args.choiceId,
        createdBy: args.actorId,
        note: args.reason ?? null,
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
      .where(eq(placement.applicationChoiceId, args.choiceId));
  }

  await tx
    .insert(placementDecision)
    .values({
      choiceId: args.choiceId,
      decision: args.decision,
      decidedBy: args.actorId,
      reason: args.reason ?? null,
      tag: args.tag ?? null,
      overQuotaConfirmed: args.overQuotaConfirmed ?? false,
    })
    .onConflictDoUpdate({
      target: placementDecision.choiceId,
      set: {
        decision: args.decision,
        decidedBy: args.actorId,
        reason: args.reason ?? null,
        tag: args.tag ?? null,
        overQuotaConfirmed: args.overQuotaConfirmed ?? false,
      },
    });
}
