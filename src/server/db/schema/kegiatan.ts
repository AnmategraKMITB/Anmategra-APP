/** Kegiatan dan periode kepengurusan (tabel `lembaga_period`). */
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgEnum,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { createTable, timestamps } from './dasar';
import {
  associationRequests,
  keanggotaan,
  lembaga,
  riwayatKepanitiaan,
} from './lembaga';
import { organizationStructure } from './organogram';
import { bestStaffKegiatan, profilKegiatan } from './rapor';

export const eventStatusEnum = pgEnum('event_status', [
  'Coming Soon',
  'On going',
  'Ended',
]);

// Tabel basis data: lembaga_period (sebelumnya event). Nama simbol TypeScript
// (`events`, `eventId`) sengaja dipertahankan di rilis 1A agar API tidak berubah.
// kepengurusan = periode kerja lembaga (mis. "2025/2026"); kegiatan = acara
// atau kepanitiaan yang tampil di daftar kegiatan publik.
export const LEMBAGA_PERIOD_KINDS = ['kegiatan', 'kepengurusan'] as const;

export type LembagaPeriodKind = (typeof LEMBAGA_PERIOD_KINDS)[number];

export const events = createTable(
  'lembaga_period',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    org_id: varchar('lembaga_id', { length: 255 }).references(() => lembaga.id),
    // CHECK kind IN (...) ditulis tangan di migrasi.
    kind: varchar('kind', { length: 32 })
      .$type<LembagaPeriodKind>()
      .notNull()
      .default('kegiatan'),
    // Label periode (mis. "2025/2026"); diisi migrasi, nullable sampai kode menulisnya.
    label: varchar('label', { length: 255 }),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    image: varchar('image', { length: 255 }),
    background_image: varchar('background_image', { length: 255 }),
    start_date: timestamp('start_date').notNull(),
    end_date: timestamp('end_date'),
    status: eventStatusEnum('status').notNull(),
    oprec_link: varchar('oprec_link', { length: 255 }),
    location: varchar('location', { length: 255 }),
    participant_limit: integer('participant_limit').notNull().default(0),
    // Jumlah orang berbeda yang ditempatkan pada struktur aktif; diisi
    // trg_placement_participant_count (migrasi 0035).
    participant_count: integer('participant_count').notNull().default(0),
    is_highlighted: boolean('is_highlighted').notNull().default(false),
    is_organogram: boolean('is_organogram').notNull().default(false),
    organogram_image: varchar('organogram_image', { length: 255 }),
    rapor_visible: boolean('rapor_visible').notNull().default(false),
    ...timestamps,
  },
  (table) => ({
    // Query "kegiatan milik lembaga" dipakai di hampir semua halaman lembaga.
    orgIdIdx: index('event_org_id_idx').on(table.org_id),
    uniqueHighlightedPerOrg: uniqueIndex('lembaga_period_highlighted_unique')
      .on(table.org_id)
      .where(sql`${table.is_highlighted} = true`),
  }),
);

export const eventsRelations = relations(events, ({ many, one }) => ({
  lembaga: one(lembaga, {
    fields: [events.org_id],
    references: [lembaga.id],
  }),
  keanggotaan: many(keanggotaan),
  associationRequests: many(associationRequests),
  bestStaffKegiatan: many(bestStaffKegiatan),
  profilKegiatan: many(profilKegiatan),
  organizationStructures: many(organizationStructure),
  riwayatKepanitiaan: many(riwayatKepanitiaan),
}));
