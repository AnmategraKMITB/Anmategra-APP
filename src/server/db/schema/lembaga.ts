/** Lembaga, keanggotaan, permintaan asosiasi, dan riwayat permanennya. */
import { relations, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  pgEnum,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './akun';
import { createTable, timestamps } from './dasar';
import { events } from './kegiatan';
import {
  organizationRole,
  organizationStructure,
  organizationUnit,
} from './organogram';
import { bestStaffLembaga, profilLembaga } from './rapor';

export const lembagaTypeEnum = pgEnum('lembaga_type', [
  'Himpunan',
  'UKM',
  'Kepanitiaan',
  'BSO',
  'Badan',
  'Pusat',
  'Organisasi',
]);

export const lembaga = createTable(
  'lembaga',
  {
    id: varchar('id', { length: 255 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // null = lembaga paling atas; jika induk dihapus, anak naik menjadi akar.
    parentId: varchar('parent_id', { length: 255 }).references(
      (): AnyPgColumn => lembaga.id,
      { onDelete: 'set null' },
    ),
    userId: varchar('user_id', { length: 255 })
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    acronym: varchar('acronym', { length: 50 }),
    description: text('description'),
    foundingDate: timestamp('founding_date', {
      mode: 'date',
      withTimezone: true,
    }),
    endingDate: timestamp('ending_date', {
      mode: 'date',
      withTimezone: true,
    }),
    type: lembagaTypeEnum('type').notNull().default('Organisasi'),
    major: varchar('major', { length: 255 }),
    field: varchar('field', { length: 255 }),
    // Jumlah keanggotaan berstatus aktif; diisi trg_membership_member_count
    // (migrasi 0035).
    memberCount: integer('member_count'),
    // Jumlah anggota menurut data resmi; diisi seed-lembaga.ts dari CSV.
    officialMemberCount: integer('official_member_count'),
    raporVisible: boolean('rapor_visible').notNull().default(false),
    ...timestamps,
  },
  (table) => ({
    parentIdx: index('lembaga_parent_id_idx').on(table.parentId),
  }),
);

export const lembagaRelations = relations(lembaga, ({ one, many }) => ({
  users: one(users, {
    fields: [lembaga.userId],
    references: [users.id],
  }),
  events: many(events),
  associationRequestsLembaga: many(associationRequestsLembaga),
  bestStaffLembaga: many(bestStaffLembaga),
  profilLembaga: many(profilLembaga),
  organizationStructures: many(organizationStructure),
  riwayatOrganisasi: many(riwayatOrganisasi),
}));

// Enum for association request status
export const associationRequestStatusEnum = pgEnum(
  'association_request_status',
  ['Pending', 'Accepted', 'Declined'],
);

// Keanggotaan (Membership) Table
export const keanggotaan = createTable(
  'keanggotaan',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    event_id: varchar('period_id', { length: 255 })
      .references(() => events.id)
      .notNull(),
    user_id: varchar('user_id', { length: 255 })
      .references(() => users.id)
      .notNull(),
    org_unit_id: varchar('org_unit_id', { length: 255 }).references(
      () => organizationUnit.id,
      { onDelete: 'set null' },
    ),
    org_role_id: varchar('org_role_id', { length: 255 }).references(
      () => organizationRole.id,
      { onDelete: 'set null' },
    ),
    position: varchar('position', { length: 255 }).notNull(),
    division: varchar('division', { length: 255 }).notNull(),
    index: integer('index').notNull().default(0),
    description: text('description'),
    ...timestamps,
  },
  (table) => ({
    uniqueEventUser: uniqueIndex('keanggotaan_period_user_unique').on(
      table.event_id,
      table.user_id,
    ),
    // Postgres does not index the child side of a FK, and ON DELETE SET NULL
    // scans it on every organization_unit/_role delete.
    orgUnitIdx: index('keanggotaan_org_unit_idx').on(table.org_unit_id),
    orgRoleIdx: index('keanggotaan_org_role_idx').on(table.org_role_id),
  }),
);

// Association Request Table
export const associationRequests = createTable('association_request', {
  id: varchar('id', { length: 255 }).primaryKey(),
  event_id: varchar('period_id', { length: 255 }).references(() => events.id, {
    onDelete: 'cascade',
  }),
  user_id: varchar('user_id', { length: 255 }).references(() => users.id, {
    onDelete: 'cascade',
  }),
  org_unit_id: varchar('org_unit_id', { length: 255 }).references(
    () => organizationUnit.id,
    { onDelete: 'set null' },
  ),
  org_role_id: varchar('org_role_id', { length: 255 }).references(
    () => organizationRole.id,
    { onDelete: 'set null' },
  ),
  position: varchar('position', { length: 255 }).notNull(),
  division: varchar('division', { length: 255 }).notNull(),
  status: associationRequestStatusEnum('status').notNull().default('Pending'),
  ...timestamps,
});

// Association Request Lembaga
export const associationRequestsLembaga = createTable(
  'association_request_lembaga',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    lembagaId: varchar('lembaga_id', { length: 255 }).references(
      () => lembaga.id,
    ),
    user_id: varchar('user_id', { length: 255 }).references(() => users.id),
    org_unit_id: varchar('org_unit_id', { length: 255 }).references(
      () => organizationUnit.id,
      { onDelete: 'set null' },
    ),
    org_role_id: varchar('org_role_id', { length: 255 }).references(
      () => organizationRole.id,
      { onDelete: 'set null' },
    ),
    position: varchar('position', { length: 255 }).notNull(),
    division: varchar('division', { length: 255 }).notNull(),
    status: associationRequestStatusEnum('status').notNull().default('Pending'),
    ...timestamps,
  },
);

// Relations for Keanggotaan
export const keanggotaanRelations = relations(keanggotaan, ({ one }) => ({
  event: one(events, {
    fields: [keanggotaan.event_id],
    references: [events.id],
  }),
  user: one(users, {
    fields: [keanggotaan.user_id],
    references: [users.id],
  }),
}));

// Relations for Association Requests
export const associationRequestRelations = relations(
  associationRequests,
  ({ one }) => ({
    event: one(events, {
      fields: [associationRequests.event_id],
      references: [events.id],
    }),
    user: one(users, {
      fields: [associationRequests.user_id],
      references: [users.id],
    }),
  }),
);

export const associationRequestLembagaRelations = relations(
  associationRequestsLembaga,
  ({ one }) => ({
    lembaga: one(lembaga, {
      fields: [associationRequestsLembaga.lembagaId],
      references: [lembaga.id],
    }),
    user: one(users, {
      fields: [associationRequestsLembaga.user_id],
      references: [users.id],
    }),
  }),
);

// Kehimpunan Table
export const kehimpunan = createTable(
  'kehimpunan',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id),
    lembagaId: varchar('lembaga_id', { length: 255 })
      .notNull()
      .references(() => lembaga.id),
    org_unit_id: varchar('org_unit_id', { length: 255 }).references(
      () => organizationUnit.id,
      { onDelete: 'set null' },
    ),
    org_role_id: varchar('org_role_id', { length: 255 }).references(
      () => organizationRole.id,
      { onDelete: 'set null' },
    ),
    division: varchar('division', { length: 255 }).notNull(),
    position: varchar('position', { length: 255 }).notNull(),
    index: integer('index').notNull().default(0),
    ...timestamps,
  },
  (table) => ({
    uniqueEventUser: uniqueIndex('kehimpunan_lembaga_user_unique').on(
      table.lembagaId,
      table.userId,
    ),
    // Postgres does not index the child side of a FK, and ON DELETE SET NULL
    // scans it on every organization_unit/_role delete.
    orgUnitIdx: index('kehimpunan_org_unit_idx').on(table.org_unit_id),
    orgRoleIdx: index('kehimpunan_org_role_idx').on(table.org_role_id),
  }),
);

export const kehimpunanRelations = relations(kehimpunan, ({ one }) => ({
  user: one(users, {
    fields: [kehimpunan.userId],
    references: [users.id],
  }),
  lembaga: one(lembaga, {
    fields: [kehimpunan.lembagaId],
    references: [lembaga.id],
  }),
}));

// Keanggotaan lembaga jangka panjang (terpisah dari jabatan per periode).
// Ditulis langsung oleh aplikasi; trigger dari `kehimpunan` sudah dicabut di
// migrasi 0035.
export const membershipStatusEnum = pgEnum('membership_status', [
  'aktif',
  'keluar',
]);

export const membershipSourceEnum = pgEnum('membership_source', [
  'import',
  'manual',
  'kaderisasi',
]);

export const lembagaMembership = createTable(
  'lembaga_membership',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    lembagaId: varchar('lembaga_id', { length: 255 })
      .notNull()
      .references(() => lembaga.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Angkatan masuk lembaga; bisa berbeda dari angkatan kuliah.
    cohortYear: integer('cohort_year'),
    cohortLabel: varchar('cohort_label', { length: 255 }),
    status: membershipStatusEnum('status').notNull().default('aktif'),
    source: membershipSourceEnum('source').notNull(),
    joinedAt: timestamp('joined_at', { mode: 'date', withTimezone: true }),
    endedAt: timestamp('ended_at', { mode: 'date', withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    lembagaIdx: index('lembaga_membership_lembaga_idx').on(table.lembagaId),
    userIdx: index('lembaga_membership_user_idx').on(table.userId),
    // Paling banyak satu keanggotaan aktif per (lembaga, user).
    activeUnique: uniqueIndex('lembaga_membership_active_unique')
      .on(table.lembagaId, table.userId)
      .where(sql`${table.status} = 'aktif'`),
  }),
);

export const lembagaMembershipRelations = relations(
  lembagaMembership,
  ({ one }) => ({
    user: one(users, {
      fields: [lembagaMembership.userId],
      references: [users.id],
    }),
    lembaga: one(lembaga, {
      fields: [lembagaMembership.lembagaId],
      references: [lembaga.id],
    }),
  }),
);

// Riwayat (Histori Permanen) - H-03
//
// Snapshot yang di-insert di aplikasi (bukan DB trigger) setiap kali user
// keluar dari kehimpunan/keanggotaan, supaya histori tetap ada walau row
// membership-nya dihapus.
export const riwayatEndReasonEnum = pgEnum('riwayat_end_reason', [
  'removed',
  'left',
]);

export const riwayatOrganisasi = createTable(
  'riwayat_organisasi',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lembagaId: varchar('lembaga_id', { length: 255 }).references(
      () => lembaga.id,
      { onDelete: 'set null' },
    ),
    lembagaNama: varchar('lembaga_nama', { length: 255 }).notNull(),
    lembagaTipe: lembagaTypeEnum('lembaga_tipe'),
    division: varchar('division', { length: 255 }).notNull(),
    position: varchar('position', { length: 255 }).notNull(),
    startedAt: timestamp('started_at', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    endedAt: timestamp('ended_at', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    endReason: riwayatEndReasonEnum('end_reason').notNull(),
    ...timestamps,
  },
  (table) => ({
    userIdIdx: index('riwayat_organisasi_user_id_idx').on(table.userId),
  }),
);

export const riwayatOrganisasiRelations = relations(
  riwayatOrganisasi,
  ({ one }) => ({
    user: one(users, {
      fields: [riwayatOrganisasi.userId],
      references: [users.id],
    }),
    lembaga: one(lembaga, {
      fields: [riwayatOrganisasi.lembagaId],
      references: [lembaga.id],
    }),
  }),
);

export const riwayatKepanitiaan = createTable(
  'riwayat_kepanitiaan',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventId: varchar('period_id', { length: 255 }).references(() => events.id, {
      onDelete: 'set null',
    }),
    eventNama: varchar('event_nama', { length: 255 }).notNull(),
    lembagaId: varchar('lembaga_id', { length: 255 }).references(
      () => lembaga.id,
      { onDelete: 'set null' },
    ),
    lembagaNama: varchar('lembaga_nama', { length: 255 }),
    division: varchar('division', { length: 255 }).notNull(),
    position: varchar('position', { length: 255 }).notNull(),
    startedAt: timestamp('started_at', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    endedAt: timestamp('ended_at', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    endReason: riwayatEndReasonEnum('end_reason').notNull(),
    ...timestamps,
  },
  (table) => ({
    userIdIdx: index('riwayat_kepanitiaan_user_id_idx').on(table.userId),
  }),
);

export const riwayatKepanitiaanRelations = relations(
  riwayatKepanitiaan,
  ({ one }) => ({
    user: one(users, {
      fields: [riwayatKepanitiaan.userId],
      references: [users.id],
    }),
    event: one(events, {
      fields: [riwayatKepanitiaan.eventId],
      references: [events.id],
    }),
    lembaga: one(lembaga, {
      fields: [riwayatKepanitiaan.lembagaId],
      references: [lembaga.id],
    }),
  }),
);
