/** Oprec: keputusan, prioritas, permintaan pindah, dan visibilitas. */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './akun';
import { createTable, timestamps } from './dasar';
import {
  application,
  applicationChoice,
  recruitment,
  recruitmentDivision,
} from './oprec';
import {
  type DecisionTag,
  type DecisionType,
  type TransferStatus,
} from './oprec-penilaian';

// ---------------------------------------------------------------------------
// Oprec: penempatan (keputusan terima/tolak, permintaan pindah, visibilitas)
//
// Alokasi berjenjang tidak disimpan sebagai kolom: tahap tiap pilihan
// diturunkan dari keputusan dan status efektifnya (src/lib/oprec/allocation.ts).
// ---------------------------------------------------------------------------

/** Keputusan akhir satu pilihan; hanya terima atau tolak (tanpa cadangan). */
export const placementDecision = createTable(
  'placement_decision',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    choiceId: varchar('choice_id', { length: 255 })
      .notNull()
      .references(() => applicationChoice.id, { onDelete: 'cascade' }),
    decision: varchar('decision', { length: 16 })
      .$type<DecisionType>()
      .notNull(),
    decidedBy: varchar('decided_by', { length: 255 })
      .notNull()
      .references(() => users.id),
    decidedAt: timestamp('decided_at', { mode: 'date', withTimezone: true })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    tag: varchar('tag', { length: 24 }).$type<DecisionTag>(),
    reason: text('reason'),
    // Menerima melewati kuota butuh konfirmasi eksplisit.
    overQuotaConfirmed: boolean('over_quota_confirmed')
      .notNull()
      .default(false),
  },
  (table) => ({
    choiceUnique: uniqueIndex('placement_decision_choice_unique').on(
      table.choiceId,
    ),
    decidedByIdx: index('placement_decision_decided_by_idx').on(
      table.decidedBy,
    ),
  }),
);

/**
 * Daftar prioritas satu divisi (metode `prioritas`). `rank` 1 = paling
 * diinginkan; NULL = tidak diprioritaskan (ditolak divisi ini) tetapi
 * penyusun menyimpan keterangan. Baris tanpa urutan dan tanpa keterangan
 * dihapus. CHECK (rank >= 1) dan (rank IS NOT NULL OR note IS NOT NULL)
 * ditulis tangan di migrasi.
 */
export const divisionPriority = createTable(
  'division_priority',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    divisionId: varchar('division_id', { length: 255 })
      .notNull()
      .references(() => recruitmentDivision.id, { onDelete: 'cascade' }),
    applicationId: varchar('application_id', { length: 255 })
      .notNull()
      .references(() => application.id, { onDelete: 'cascade' }),
    rank: integer('rank'),
    /** Catatan penyusun (alasan urutan); tidak pernah tampil ke pendaftar. */
    note: text('note'),
    updatedBy: varchar('updated_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    applicationIdx: index('division_priority_application_idx').on(
      table.applicationId,
    ),
    divisionApplicationUnique: uniqueIndex(
      'division_priority_division_application_unique',
    ).on(table.divisionId, table.applicationId),
    divisionRankUnique: uniqueIndex('division_priority_division_rank_unique')
      .on(table.divisionId, table.rank)
      .where(sql`${table.rank} IS NOT NULL`),
  }),
);

/**
 * Permintaan pindah selama masa banding. Satu permintaan terbuka per pendaftar
 * (indeks unik parsial ditulis tangan di migrasi).
 */
export const transferRequest = createTable(
  'transfer_request',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recruitmentId: varchar('recruitment_id', { length: 255 })
      .notNull()
      .references(() => recruitment.id, { onDelete: 'cascade' }),
    applicationId: varchar('application_id', { length: 255 })
      .notNull()
      .references(() => application.id, { onDelete: 'cascade' }),
    fromDivisionId: varchar('from_division_id', { length: 255 })
      .notNull()
      .references(() => recruitmentDivision.id, { onDelete: 'cascade' }),
    toDivisionId: varchar('to_division_id', { length: 255 })
      .notNull()
      .references(() => recruitmentDivision.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    status: varchar('status', { length: 16 })
      .$type<TransferStatus>()
      .notNull()
      .default('diminta'),
    requestedBy: varchar('requested_by', { length: 255 })
      .notNull()
      .references(() => users.id),
    resolvedBy: varchar('resolved_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    resolvedAt: timestamp('resolved_at', {
      mode: 'date',
      withTimezone: true,
    }),
    resolutionNote: text('resolution_note'),
    ...timestamps,
  },
  (table) => ({
    recruitmentIdx: index('transfer_request_recruitment_idx').on(
      table.recruitmentId,
    ),
    applicationIdx: index('transfer_request_application_idx').on(
      table.applicationId,
    ),
    openUnique: uniqueIndex('transfer_request_open_unique')
      .on(table.applicationId)
      .where(sql`${table.status} = 'diminta'`),
  }),
);

/**
 * Pengecualian visibilitas antar divisi di atas `recruitment.visibility_default`.
 * `allowed = false` mengecualikan walau bawaan benar. Hanya lihat, tanpa ubah.
 */
export const recruitmentVisibilityOverride = createTable(
  'recruitment_visibility_override',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recruitmentId: varchar('recruitment_id', { length: 255 })
      .notNull()
      .references(() => recruitment.id, { onDelete: 'cascade' }),
    viewerDivisionId: varchar('viewer_division_id', { length: 255 })
      .notNull()
      .references(() => recruitmentDivision.id, { onDelete: 'cascade' }),
    targetDivisionId: varchar('target_division_id', { length: 255 })
      .notNull()
      .references(() => recruitmentDivision.id, { onDelete: 'cascade' }),
    allowed: boolean('allowed').notNull(),
  },
  (table) => ({
    pairUnique: uniqueIndex('recruitment_visibility_override_unique').on(
      table.recruitmentId,
      table.viewerDivisionId,
      table.targetDivisionId,
    ),
  }),
);
