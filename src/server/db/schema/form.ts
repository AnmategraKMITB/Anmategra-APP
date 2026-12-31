/** Formulir dinamis beserta jawabannya. */
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './akun';
import { createTable, timestamps } from './dasar';
import { events } from './kegiatan';
import { lembaga } from './lembaga';

// ---------------------------------------------------------------------------
// Dynamic Form Builder (#210)
//
// `status` and `type` are varchar + a hand-written CHECK (see the migration),
// not pgEnum: adding a value to a pgEnum and using it in the same migration
// batch fails on an empty database (the 0005/0006 incident), and new field
// types are expected later.
// ---------------------------------------------------------------------------

export const FORM_STATUSES = ['Draft', 'Published', 'Closed'] as const;

export type FormStatus = (typeof FORM_STATUSES)[number];

export const FORM_FIELD_TYPES = [
  'short_text',
  'long_text',
  'number',
  'date',
  'single_choice',
  'multiple_choice',
  'checkbox',
  'text_block',
  'link',
  'matrix',
  'scale',
  'file',
  // Pilihan divisi untuk form terikat oprec; paling banyak satu per form.
  'unit_choice',
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const form = createTable(
  'form',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Exactly one of lembagaId / eventId is set (CHECK form_owner_xor).
    lembagaId: varchar('lembaga_id', { length: 255 }).references(
      () => lembaga.id,
      { onDelete: 'cascade' },
    ),
    eventId: varchar('period_id', { length: 255 }).references(() => events.id, {
      onDelete: 'cascade',
    }),
    title: varchar('title', { length: 255 }).notNull(),
    /** Stub publik opsional: `/forms/<slug>`. NULL = pakai id. */
    slug: varchar('slug', { length: 80 }),
    description: text('description'),
    status: varchar('status', { length: 16 })
      .$type<FormStatus>()
      .notNull()
      .default('Draft'),
    closesAt: timestamp('closes_at', { mode: 'date', withTimezone: true }),
    allowMultipleSubmissions: boolean('allow_multiple_submissions')
      .notNull()
      .default(false),
    /** Hanya sah bila `allowMultipleSubmissions` mati (CHECK di migrasi). */
    allowEditAfterSubmit: boolean('allow_edit_after_submit')
      .notNull()
      .default(false),
    /** `null` = tanpa kuota; CHECK (NULL atau > 0) di migrasi. */
    maxResponses: integer('max_responses'),
    publishedAt: timestamp('published_at', {
      mode: 'date',
      withTimezone: true,
    }),
    createdBy: varchar('created_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    // Public read-only preview link; the token is random and can be rotated.
    previewToken: varchar('preview_token', { length: 64 }),
    previewEnabled: boolean('preview_enabled').notNull().default(false),
    // Shapes are enforced by Zod in form.type.ts (FormSettingsSchema etc.).
    settings: jsonb('settings')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    theme: jsonb('theme')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    welcome: jsonb('welcome')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    ...timestamps,
  },
  (table) => ({
    lembagaIdx: index('form_lembaga_id_idx').on(table.lembagaId),
    eventIdx: index('form_period_id_idx').on(table.eventId),
    previewTokenUnique: uniqueIndex('form_preview_token_unique').on(
      table.previewToken,
    ),
    slugUnique: uniqueIndex('form_slug_unique').on(table.slug),
  }),
);

export const formSection = createTable(
  'form_section',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    formId: varchar('form_id', { length: 255 })
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    // No UNIQUE: reordering rewrites every row inside one transaction.
    // CHECK form_section_sort_order_check (>= 0) lives in the migration SQL.
    sortOrder: integer('sort_order').notNull(),
    /** Kondisi "tampil jika"; bentuknya divalidasi oleh `~/lib/forms/conditions`. */
    condition: jsonb('condition'),
    ...timestamps,
  },
  (table) => ({
    formOrderIdx: index('form_section_form_order_idx').on(
      table.formId,
      table.sortOrder,
    ),
  }),
);

export const formField = createTable(
  'form_field',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    formId: varchar('form_id', { length: 255 })
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    // Setiap pertanyaan wajib berada di satu bagian; section tidak bisa
    // dihapus selama masih berisi pertanyaan (ON DELETE restrict).
    sectionId: varchar('section_id', { length: 255 })
      .notNull()
      .references(() => formSection.id, { onDelete: 'restrict' }),
    type: varchar('type', { length: 32 }).$type<FormFieldType>().notNull(),
    label: varchar('label', { length: 500 }).notNull(),
    description: text('description'),
    required: boolean('required').notNull().default(false),
    // Per-type validation rules; the shape is enforced by Zod in form.type.ts.
    config: jsonb('config')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    // No UNIQUE: reordering rewrites every row inside one transaction.
    sortOrder: integer('sort_order').notNull(),
    // Set instead of deleting once the field has answers.
    /** Ilustrasi dekoratif `{ url, key, alt }` (UploadThing); bentuknya divalidasi di tipe API. */
    image: jsonb('image'),
    condition: jsonb('condition'),
    archivedAt: timestamp('archived_at', { mode: 'date', withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    formSectionOrderIdx: index('form_field_form_section_order_idx').on(
      table.formId,
      table.sectionId,
      table.sortOrder,
    ),
    // Satu blok Pilihan (unit_choice) aktif per form.
    unitChoiceUnique: uniqueIndex('form_field_unit_choice_unique')
      .on(table.formId)
      .where(
        sql`${table.type} = 'unit_choice' AND ${table.archivedAt} IS NULL`,
      ),
  }),
);

/**
 * Berkas UploadThing milik satu form. Baris dibuat saat unggahan selesai,
 * sehingga menghapus gambar hanya bisa menyentuh berkas yang diunggah untuk
 * form itu — bukan kunci sembarang yang dikirim klien.
 */
export const formImage = createTable(
  'form_image',
  {
    key: varchar('key', { length: 255 }).notNull().primaryKey(),
    formId: varchar('form_id', { length: 255 })
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    url: varchar('url', { length: 2048 }).notNull(),
    ...timestamps,
  },
  (table) => ({
    formIdx: index('form_image_form_id_idx').on(table.formId),
  }),
);

export const formFieldOption = createTable(
  'form_field_option',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    fieldId: varchar('field_id', { length: 255 })
      .notNull()
      .references(() => formField.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 255 }).notNull(),
    sortOrder: integer('sort_order').notNull(),
    archivedAt: timestamp('archived_at', { mode: 'date', withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    fieldOrderIdx: index('form_field_option_field_order_idx').on(
      table.fieldId,
      table.sortOrder,
    ),
  }),
);

/**
 * Layar penutup setelah kirim. Yang bersyarat dan terpenuhi dipilih server
 * lebih dulu (menurut `sort_order`), lalu yang tanpa syarat.
 */
export const formEnding = createTable(
  'form_ending',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    formId: varchar('form_id', { length: 255 })
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    // CHECK form_ending_sort_order_check (>= 0) lives in the migration SQL.
    sortOrder: integer('sort_order').notNull(),
    condition: jsonb('condition'),
    ...timestamps,
  },
  (table) => ({
    formOrderIdx: index('form_ending_form_order_idx').on(
      table.formId,
      table.sortOrder,
    ),
  }),
);

export const formSubmission = createTable(
  'form_submission',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    formId: varchar('form_id', { length: 255 })
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endingId: varchar('ending_id', { length: 255 }).references(
      () => formEnding.id,
      { onDelete: 'set null' },
    ),
    submittedAt: timestamp('submitted_at', { mode: 'date', withTimezone: true })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    /** Berubah saat pengisi menyunting jawaban; `submittedAt` tetap. */
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    formUserIdx: index('form_submission_form_user_idx').on(
      table.formId,
      table.userId,
    ),
  }),
);

/**
 * One row per answered field. `fieldLabel` / `fieldType` and the option labels
 * inside `value` are snapshots taken at submit time, so an answer stays
 * readable after its field is edited, archived or deleted.
 */
export const formAnswer = createTable(
  'form_answer',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    submissionId: varchar('submission_id', { length: 255 })
      .notNull()
      .references(() => formSubmission.id, { onDelete: 'cascade' }),
    fieldId: varchar('field_id', { length: 255 }).references(
      () => formField.id,
      { onDelete: 'set null' },
    ),
    fieldLabel: varchar('field_label', { length: 500 }).notNull(),
    fieldType: varchar('field_type', { length: 32 })
      .$type<FormFieldType>()
      .notNull(),
    value: jsonb('value').notNull(),
  },
  (table) => ({
    submissionFieldUnique: uniqueIndex(
      'form_answer_submission_field_unique',
    ).on(table.submissionId, table.fieldId),
    fieldIdx: index('form_answer_field_id_idx').on(table.fieldId),
  }),
);

/**
 * Pilihan pertanyaan ekspor yang disimpan bersama per form (mis. "Data diri":
 * foto, kontak darurat, MBTI). Dipakai ekspor respons Forms dan ekspor Oprec
 * yang memakai form ini. Pertanyaan yang sudah terhapus diabaikan saat dibaca.
 */
export const formExportPreset = createTable(
  'form_export_preset',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    formId: varchar('form_id', { length: 255 })
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    fieldIds: jsonb('field_ids').$type<string[]>().notNull().default([]),
    createdBy: varchar('created_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    ...timestamps,
  },
  (table) => ({
    formNameUnique: uniqueIndex('form_export_preset_form_name_unique').on(
      table.formId,
      table.name,
    ),
  }),
);

export const formRelations = relations(form, ({ one, many }) => ({
  lembaga: one(lembaga, {
    fields: [form.lembagaId],
    references: [lembaga.id],
  }),
  event: one(events, {
    fields: [form.eventId],
    references: [events.id],
  }),
  fields: many(formField),
  submissions: many(formSubmission),
}));

export const formFieldRelations = relations(formField, ({ one, many }) => ({
  form: one(form, {
    fields: [formField.formId],
    references: [form.id],
  }),
  options: many(formFieldOption),
}));

export const formFieldOptionRelations = relations(
  formFieldOption,
  ({ one }) => ({
    field: one(formField, {
      fields: [formFieldOption.fieldId],
      references: [formField.id],
    }),
  }),
);

export const formSubmissionRelations = relations(
  formSubmission,
  ({ one, many }) => ({
    form: one(form, {
      fields: [formSubmission.formId],
      references: [form.id],
    }),
    user: one(users, {
      fields: [formSubmission.userId],
      references: [users.id],
    }),
    answers: many(formAnswer),
  }),
);

export const formAnswerRelations = relations(formAnswer, ({ one }) => ({
  submission: one(formSubmission, {
    fields: [formAnswer.submissionId],
    references: [formSubmission.id],
  }),
  field: one(formField, {
    fields: [formAnswer.fieldId],
    references: [formField.id],
  }),
}));
