/** Best staff, profil, dan nilai rapor. */
import { relations } from 'drizzle-orm';
import {
  integer,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { mahasiswa } from './akun';
import { createTable } from './dasar';
import { events } from './kegiatan';
import { lembaga } from './lembaga';

// Best Staff
export const bestStaffKegiatan = createTable('best_staff_kegiatan', {
  id: varchar('id', { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  eventId: varchar('period_id', { length: 255 })
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  mahasiswaId: varchar('mahasiswa_id', { length: 255 })
    .references(() => mahasiswa.userId, { onDelete: 'cascade' })
    .notNull(),
  division: varchar('division', { length: 255 }).notNull(),
  startDate: timestamp('start_date', {
    mode: 'date',
    withTimezone: true,
  }).notNull(),
  endDate: timestamp('end_date', {
    mode: 'date',
    withTimezone: true,
  }).notNull(),
});

export const bestStaffLembaga = createTable('best_staff_lembaga', {
  id: varchar('id', { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  lembagaId: varchar('lembaga_id', { length: 255 })
    .references(() => lembaga.id, { onDelete: 'cascade' })
    .notNull(),
  mahasiswaId: varchar('mahasiswa_id', { length: 255 })
    .references(() => mahasiswa.userId, { onDelete: 'cascade' })
    .notNull(),
  division: varchar('division', { length: 255 }).notNull(),
  startDate: timestamp('start_date', {
    mode: 'date',
    withTimezone: true,
  }).notNull(),
  endDate: timestamp('end_date', {
    mode: 'date',
    withTimezone: true,
  }).notNull(),
});

export const bestStaffKegiatanRelations = relations(
  bestStaffKegiatan,
  ({ one }) => ({
    event: one(events, {
      fields: [bestStaffKegiatan.eventId],
      references: [events.id],
    }),
    mahasiswa: one(mahasiswa, {
      fields: [bestStaffKegiatan.mahasiswaId],
      references: [mahasiswa.userId],
    }),
  }),
);

export const bestStaffLembagaRelations = relations(
  bestStaffLembaga,
  ({ one }) => ({
    lembaga: one(lembaga, {
      fields: [bestStaffLembaga.lembagaId],
      references: [lembaga.id],
    }),
    mahasiswa: one(mahasiswa, {
      fields: [bestStaffLembaga.mahasiswaId],
      references: [mahasiswa.userId],
    }),
  }),
);

// Profil
export const profilKM = createTable('profil_km', {
  id: varchar('id', { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  description: text('description').notNull(),
});

export const profilKegiatan = createTable('profil_kegiatan', {
  id: varchar('id', { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  eventId: varchar('period_id', { length: 255 })
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description').notNull(),
});

export const profilLembaga = createTable('profil_lembaga', {
  id: varchar('id', { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  lembagaId: varchar('lembaga_id', { length: 255 })
    .references(() => lembaga.id, { onDelete: 'cascade' })
    .notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description').notNull(),
});

export const pemetaanProfilKegiatan = createTable(
  'pemetaan_profil_kegiatan',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    profilKegiatanId: varchar('profil_kegiatan_id', { length: 255 })
      .references(() => profilKegiatan.id, { onDelete: 'cascade' })
      .notNull(),
    profilKMId: varchar('profil_km_id', { length: 255 })
      .references(() => profilKM.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => ({
    uniqueProfilKegiatanKM: uniqueIndex(
      'pemetaan_profil_kegiatan_profil_km_unique',
    ).on(table.profilKegiatanId, table.profilKMId),
  }),
);

export const pemetaanProfilLembaga = createTable(
  'pemetaan_profil_lembaga',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    profilLembagaId: varchar('profil_lembaga_id', { length: 255 })
      .references(() => profilLembaga.id, { onDelete: 'cascade' })
      .notNull(),
    profilKMId: varchar('profil_km_id', { length: 255 })
      .references(() => profilKM.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => ({
    uniqueProfilLembagaKM: uniqueIndex(
      'pemetaan_profil_lembaga_profil_km_unique',
    ).on(table.profilLembagaId, table.profilKMId),
  }),
);

export const nilaiProfilKegiatan = createTable(
  'nilai_profil_kegiatan',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    profilId: varchar('profil_id', { length: 255 })
      .references(() => profilKegiatan.id, { onDelete: 'cascade' })
      .notNull(),
    mahasiswaId: varchar('mahasiswa_id', { length: 255 })
      .references(() => mahasiswa.userId, { onDelete: 'cascade' })
      .notNull(),
    nilai: integer('nilai'),
  },
  (table) => {
    return {
      uniqueNilai: uniqueIndex('nilai_profil_kegiatan_unique').on(
        table.profilId,
        table.mahasiswaId,
      ),
    };
  },
);

export const nilaiProfilLembaga = createTable(
  'nilai_profil_lembaga',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    profilId: varchar('profil_id', { length: 255 })
      .references(() => profilLembaga.id, { onDelete: 'cascade' })
      .notNull(),
    mahasiswaId: varchar('mahasiswa_id', { length: 255 })
      .references(() => mahasiswa.userId, { onDelete: 'cascade' })
      .notNull(),
    nilai: integer('nilai'),
  },
  (table) => {
    return {
      uniqueNilai: uniqueIndex('nilai_profil_lembaga_unique').on(
        table.profilId,
        table.mahasiswaId,
      ),
    };
  },
);

export const profilKMRelations = relations(profilKM, ({ many }) => ({
  pemetaanProfilKegiatan: many(pemetaanProfilKegiatan),
  pemetaanProfilLembaga: many(pemetaanProfilLembaga),
}));

export const profilKegiatanRelations = relations(
  profilKegiatan,
  ({ one, many }) => ({
    pemetaanProfilKegiatan: many(pemetaanProfilKegiatan),
    event: one(events, {
      fields: [profilKegiatan.eventId],
      references: [events.id],
    }),
    nilaiProfilKegiatan: many(nilaiProfilKegiatan),
  }),
);

export const profilLembagaRelations = relations(
  profilLembaga,
  ({ one, many }) => ({
    pemetaanProfilLembaga: many(pemetaanProfilLembaga),
    lembaga: one(lembaga, {
      fields: [profilLembaga.lembagaId],
      references: [lembaga.id],
    }),
    nilaiProfilLembaga: many(nilaiProfilLembaga),
  }),
);

export const pemetaanProfilKegiatanRelations = relations(
  pemetaanProfilKegiatan,
  ({ one }) => ({
    profilKegiatan: one(profilKegiatan, {
      fields: [pemetaanProfilKegiatan.profilKegiatanId],
      references: [profilKegiatan.id],
    }),
    profilKM: one(profilKM, {
      fields: [pemetaanProfilKegiatan.profilKMId],
      references: [profilKM.id],
    }),
  }),
);

export const pemetaanProfilLembagaRelations = relations(
  pemetaanProfilLembaga,
  ({ one }) => ({
    profilLembaga: one(profilLembaga, {
      fields: [pemetaanProfilLembaga.profilLembagaId],
      references: [profilLembaga.id],
    }),
    profilKM: one(profilKM, {
      fields: [pemetaanProfilLembaga.profilKMId],
      references: [profilKM.id],
    }),
  }),
);

export const nilaiProfilKegiatanRelations = relations(
  nilaiProfilKegiatan,
  ({ one }) => ({
    profilKegiatan: one(profilKegiatan, {
      fields: [nilaiProfilKegiatan.profilId],
      references: [profilKegiatan.id],
    }),
    mahasiswa: one(mahasiswa, {
      fields: [nilaiProfilKegiatan.mahasiswaId],
      references: [mahasiswa.userId],
    }),
  }),
);

export const nilaiProfilLembagaRelations = relations(
  nilaiProfilLembaga,
  ({ one }) => ({
    profilLembaga: one(profilLembaga, {
      fields: [nilaiProfilLembaga.profilId],
      references: [profilLembaga.id],
    }),
    mahasiswa: one(mahasiswa, {
      fields: [nilaiProfilLembaga.mahasiswaId],
      references: [mahasiswa.userId],
    }),
  }),
);
