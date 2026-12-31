/** Organogram: struktur, unit, posisi, dan orang yang menempatinya. */
import { relations, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './akun';
import { createTable, timestamps } from './dasar';
import { events } from './kegiatan';
import { lembaga } from './lembaga';
import { applicationChoice } from './oprec';

// Organization Structure
export const organizationStructure = createTable(
  'organization_structure',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    lembagaId: varchar('lembaga_id', { length: 255 }).references(
      () => lembaga.id,
      { onDelete: 'cascade' },
    ),
    eventId: varchar('period_id', { length: 255 }).references(() => events.id, {
      onDelete: 'cascade',
    }),
    name: varchar('name', { length: 255 }).notNull(),
    is_active: boolean('is_active').notNull().default(true),
    // Nama level per kedalaman di bawah akar: indeks 0 = kedalaman 1 (mis.
    // ["Bidang", "Divisi"]); akar memakai `type_label`-nya. UI memakai nama ini,
    // bukan kata "unit". Null = pakai bawaan.
    levelLabels: jsonb('level_labels').$type<string[]>(),
    // Daftar rank berurutan (senior ke junior), mis. [{ id: "head", label: "Ketua" }, ...].
    // Null = daftar bawaan (DEFAULT_ORGANIZATION_RANKS).
    ranks: jsonb('ranks').$type<OrganizationRankDef[]>(),
    // Kunci edit: ketua dapat mematikan edit agar organogram tidak berubah.
    editLocked: boolean('edit_locked').notNull().default(false),
    // Naik satu setiap penyimpanan pohon; dipakai untuk mendeteksi dua orang yang
    // mengedit bersamaan (lebih andal daripada membandingkan timestamp).
    version: integer('version').notNull().default(0),
    lockedBy: varchar('locked_by', { length: 255 }).references(() => users.id, {
      onDelete: 'set null',
    }),
    lockedAt: timestamp('locked_at', { mode: 'date', withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    // A structure belongs to exactly one owner; the XOR itself is a CHECK
    // constraint hand-written in the migration (drizzle-kit cannot emit those).
    activeLembagaUnique: uniqueIndex(
      'organization_structure_active_lembaga_unique',
    )
      .on(table.lembagaId)
      .where(sql`${table.is_active} = true AND ${table.lembagaId} IS NOT NULL`),
    activeEventUnique: uniqueIndex(
      'organization_structure_active_period_unique',
    )
      .on(table.eventId)
      .where(sql`${table.is_active} = true AND ${table.eventId} IS NOT NULL`),
  }),
);

/**
 * Labels a unit carries. `level` is the unit's DEPTH in the tree (root = 0, see
 * `ROOT_DEPTH`), NOT a fixed function of `kind`. The single root is the lembaga
 * or kepanitiaan itself (where the Ketua sits); since 0057 every structure has
 * one root and Bidang/Divisi start at depth 1. Ordering rules between kinds are
 * enforced in the router, not the database.
 */
export const ORGANIZATION_UNIT_KINDS = [
  'Bidang',
  'Divisi',
  'Subdivisi',
] as const;

export type OrganizationUnitKind = (typeof ORGANIZATION_UNIT_KINDS)[number];

export const ORGANIZATION_UNIT_MAX_LEVEL = 3;

// Organization Unit
export const organizationUnit = createTable(
  'organization_unit',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    structure_id: varchar('structure_id', { length: 255 })
      .references(() => organizationStructure.id, { onDelete: 'cascade' })
      .notNull(),
    // `no action` rather than `restrict`: restrict is checked immediately, so
    // cascading a structure delete into a multi-level tree would abort with
    // 23503 and make deleting a lembaga fail. `no action` defers the check to
    // end-of-statement, still rejecting a direct delete of a unit with children.
    parent_id: varchar('parent_id', { length: 255 }).references(
      (): AnyPgColumn => organizationUnit.id,
      { onDelete: 'no action' },
    ),
    name: varchar('name', { length: 255 }).notNull(),
    // Dibuang saat Fase 2D selesai; unit baru memakai `typeLabel` dan kolom ini null.
    kind: varchar('kind', { length: 255 }).$type<OrganizationUnitKind>(),
    // Kedalaman di pohon (akar = 0 sejak 0057), tanpa batas atas sejak 0033; diisi editor baru.
    level: integer('level').notNull(),
    sort_order: integer('sort_order').notNull().default(0),
    // Label bebas pengganti `kind` (Bidang/Divisi/Subdivisi); `kind` dan `level`
    // dibuang saat router baru menggantikan yang lama (Fase 2B).
    typeLabel: varchar('type_label', { length: 255 }),
    // Deskripsi kerja bagian (apa yang dikerjakan); dipakai juga oleh formulir oprec nanti.
    description: text('description'),
    // Pengaturan tampilan editor (tata letak, tier, sisi, ...).
    layout: jsonb('layout').$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (table) => ({
    structureIdx: index('organization_unit_structure_idx').on(
      table.structure_id,
    ),
    parentIdx: index('organization_unit_parent_idx').on(table.parent_id),
    siblingOrderIdx: index('organization_unit_sibling_order_idx').on(
      table.structure_id,
      table.parent_id,
      table.sort_order,
    ),
  }),
);

// Organization Role
export const organizationRole = createTable(
  'organization_role',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    structure_id: varchar('structure_id', { length: 255 })
      .references(() => organizationStructure.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    ring_level: integer('ring_level').notNull(),
    sort_order: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => ({
    structureIdx: index('organization_role_structure_idx').on(
      table.structure_id,
    ),
  }),
);

// Posisi milik satu unit pada satu periode (tidak dipakai ulang antar periode).
// Menggantikan organization_role, yang menempel pada struktur dan bukan unit.
// Rank adalah urutan senioritas di dalam bagian dan bisa disusun per organogram
// (mis. menambah Sekretaris dan Bendahara di antara Wakil dan Staf). Posisi
// menyimpan id rank; daftar dan labelnya ada di organization_structure.ranks.
export type OrganizationRankDef = { id: string; label: string };

export type OrganizationPositionRank = string;

export const RANK_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/** Daftar rank bawaan, dipakai selama sebuah struktur belum menyusun daftarnya sendiri. */
export const DEFAULT_ORGANIZATION_RANKS: readonly OrganizationRankDef[] = [
  { id: 'head', label: 'Kepala' },
  { id: 'vice', label: 'Wakil' },
  { id: 'coordinator', label: 'Koordinator' },
  { id: 'staff', label: 'Staf' },
];

export const ORGANIZATION_POSITION_KINDS = [
  'struktural',
  'nonstruktural',
] as const;

export type OrganizationPositionKind =
  (typeof ORGANIZATION_POSITION_KINDS)[number];

export const organizationPosition = createTable(
  'organization_position',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Hapus unit menghapus posisinya, tetapi placement (on delete restrict)
    // menahan penghapusan selama masih ada orang di posisi itu.
    unitId: varchar('unit_id', { length: 255 })
      .notNull()
      .references(() => organizationUnit.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    rank: varchar('rank', { length: 32 })
      .$type<OrganizationPositionRank>()
      .notNull(),
    kind: varchar('kind', { length: 32 })
      .$type<OrganizationPositionKind>()
      .notNull()
      .default('struktural'),
    // 0 = tanpa batas. CHECK quota >= 0 ditulis tangan di migrasi; penegakan
    // batas dilakukan di aplikasi (di dalam transaksi), bukan trigger.
    quota: integer('quota').notNull().default(0),
    hidden: boolean('hidden').notNull().default(false),
    sort_order: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => ({
    unitIdx: index('organization_position_unit_idx').on(table.unitId),
  }),
);

export const placementSourceEnum = pgEnum('placement_source', [
  'oprec',
  'closerec',
  'manual',
  'import',
]);

// Orang sungguhan di sebuah posisi. Periode tidak disimpan: posisi > unit >
// struktur > periode. Satu orang boleh memegang beberapa posisi. Menggantikan
// keanggotaan dan kehimpunan (Fase 2D).
export const placement = createTable(
  'placement',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    positionId: varchar('position_id', { length: 255 })
      .notNull()
      .references(() => organizationPosition.id, { onDelete: 'restrict' }),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    source: placementSourceEnum('source').notNull(),
    // Pilihan oprec yang menghasilkan penempatan ini; null untuk placement
    // manual/impor atau bila pilihannya dihapus.
    applicationChoiceId: varchar('application_choice_id', {
      length: 255,
    }).references(() => applicationChoice.id, { onDelete: 'set null' }),
    note: text('note'),
    // Urutan penempatan di daftar anggota periode (pengganti `index` keanggotaan).
    sortOrder: integer('sort_order').notNull().default(0),
    // Nullable agar data hasil migrasi/impor tetap bisa masuk.
    createdBy: varchar('created_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    ...timestamps,
  },
  (table) => ({
    positionUserUnique: uniqueIndex('placement_position_user_unique').on(
      table.positionId,
      table.userId,
    ),
    userIdx: index('placement_user_idx').on(table.userId),
  }),
);

export const organizationPositionRelations = relations(
  organizationPosition,
  ({ one, many }) => ({
    unit: one(organizationUnit, {
      fields: [organizationPosition.unitId],
      references: [organizationUnit.id],
    }),
    placements: many(placement),
  }),
);

export const placementRelations = relations(placement, ({ one }) => ({
  position: one(organizationPosition, {
    fields: [placement.positionId],
    references: [organizationPosition.id],
  }),
  user: one(users, {
    fields: [placement.userId],
    references: [users.id],
  }),
}));

// Organization Structure Relations
export const organizationStructureRelations = relations(
  organizationStructure,
  ({ one, many }) => ({
    lembaga: one(lembaga, {
      fields: [organizationStructure.lembagaId],
      references: [lembaga.id],
    }),
    event: one(events, {
      fields: [organizationStructure.eventId],
      references: [events.id],
    }),
    units: many(organizationUnit),
    roles: many(organizationRole),
  }),
);

// Organization Unit Relations
export const organizationUnitRelations = relations(
  organizationUnit,
  ({ one, many }) => ({
    structure: one(organizationStructure, {
      fields: [organizationUnit.structure_id],
      references: [organizationStructure.id],
    }),
    parent: one(organizationUnit, {
      fields: [organizationUnit.parent_id],
      references: [organizationUnit.id],
      relationName: 'unitHierarchy',
    }),
    children: many(organizationUnit, { relationName: 'unitHierarchy' }),
  }),
);

// Organization Role Relations
export const organizationRoleRelations = relations(
  organizationRole,
  ({ one }) => ({
    structure: one(organizationStructure, {
      fields: [organizationRole.structure_id],
      references: [organizationStructure.id],
    }),
  }),
);
