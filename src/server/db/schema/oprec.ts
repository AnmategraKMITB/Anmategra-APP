/** Oprec: pengaturan dan pendaftaran. */
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './akun';
import { createTable, timestamps } from './dasar';
import { form, formSection, formSubmission } from './form';
import { events } from './kegiatan';
import { organizationPosition, organizationUnit } from './organogram';

// ---------------------------------------------------------------------------
// Oprec (open recruitment): inti pendaftaran
//
// Kolom berstatus memakai varchar + CHECK tulisan tangan di migrasi, bukan
// pgEnum (alasan yang sama dengan form_*): nilai baru akan datang di fase
// penilaian dan penempatan. Kuota divisi tidak diduplikasi; ia dibaca dari
// organization_position.quota.
// ---------------------------------------------------------------------------

export const RECRUITMENT_STATUSES = ['draft', 'open', 'closed'] as const;

export type RecruitmentStatus = (typeof RECRUITMENT_STATUSES)[number];

export const PLACEMENT_STATES = ['berjalan', 'masa_banding', 'final'] as const;

export type PlacementState = (typeof PLACEMENT_STATES)[number];

export const SCORING_MODES = ['skor', 'keputusan_langsung'] as const;

export type ScoringMode = (typeof SCORING_MODES)[number];

export const STATUS_METHODS = [
  'ambang',
  'peringkat_kuota',
  'peringkat_kuota_minimum',
] as const;

export type StatusMethod = (typeof STATUS_METHODS)[number];

export const SCORE_SOURCES = ['umum', 'divisi', 'gabungan'] as const;

export type ScoreSource = (typeof SCORE_SOURCES)[number];

/** S13: siapa yang menilai pendaftar. `ketua` = Kadiv masing-masing, `umum` = hanya penilai umum. */
export const ASSESSOR_MODES = ['ketua', 'umum', 'keduanya'] as const;

export type AssessorMode = (typeof ASSESSOR_MODES)[number];

/**
 * Cara penempatan. `manual`: pengambil keputusan menerima/menolak per pilihan.
 * `prioritas`: tiap divisi menyusun daftar prioritas, lalu sistem menempatkan
 * pendaftar otomatis (deferred acceptance, src/lib/oprec/matching.ts).
 */
export const PLACEMENT_METHODS = ['manual', 'prioritas'] as const;

export type PlacementMethod = (typeof PLACEMENT_METHODS)[number];

/** S20: siapa yang boleh membuka menu Hasil. */
export const RESULTS_ACCESS_MODES = ['admin', 'admin_ketua', 'semua'] as const;

export type ResultsAccessMode = (typeof RESULTS_ACCESS_MODES)[number];

export const ELIGIBILITY_MATCHES = ['all', 'any'] as const;

export type EligibilityMatch = (typeof ELIGIBILITY_MATCHES)[number];

export const ELIGIBILITY_ATTRIBUTES = [
  'angkatan_kuliah',
  'fakultas',
  'prodi',
  'status_mahasiswa',
  'keanggotaan_lembaga',
  'angkatan_lembaga',
] as const;

export type EligibilityAttribute = (typeof ELIGIBILITY_ATTRIBUTES)[number];

export const ELIGIBILITY_OPERATORS = [
  'eq',
  'neq',
  'in',
  'not_in',
  'gt',
  'gte',
  'lt',
  'lte',
  'between',
  'contains',
] as const;

export type EligibilityOperator = (typeof ELIGIBILITY_OPERATORS)[number];

export const APPLICATION_SOURCES = ['form', 'closerec'] as const;

export type ApplicationSource = (typeof APPLICATION_SOURCES)[number];

export const CHOICE_ORIGINS = ['dipilih', 'dialihkan', 'closerec'] as const;

export type ChoiceOrigin = (typeof CHOICE_ORIGINS)[number];

export const COMPUTED_STATUSES = [
  'belum_lengkap',
  'perlu_ditinjau',
  'lolos',
  'tidak_lolos',
] as const;

export type ComputedStatus = (typeof COMPUTED_STATUSES)[number];

/** Mengapa status hitungan tidak lolos (atau seri di batas kuota). */
export const STATUS_REASONS = [
  'gugur',
  'nilai_minimum',
  'di_luar_kuota',
  'seri_di_batas',
] as const;

export type StatusReason = (typeof STATUS_REASONS)[number];

export const recruitment = createTable(
  'recruitment',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Periode lembaga yang menjalankan; form dan organogram mengikutinya.
    periodId: varchar('period_id', { length: 255 })
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    // Satu form hanya untuk satu oprec (unik); satu periode boleh banyak oprec.
    formId: varchar('form_id', { length: 255 })
      .notNull()
      .references(() => form.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 255 }).notNull(),
    status: varchar('status', { length: 16 })
      .$type<RecruitmentStatus>()
      .notNull()
      .default('draft'),
    placementState: varchar('placement_state', { length: 16 })
      .$type<PlacementState>()
      .notNull()
      .default('berjalan'),
    resultsReleasedAt: timestamp('results_released_at', {
      mode: 'date',
      withTimezone: true,
    }),
    /** Waktu tayang terjadwal; kosong = tayang begitu dirilis. Dikosongkan saat rilis ditarik. */
    resultsPublishAt: timestamp('results_publish_at', {
      mode: 'date',
      withTimezone: true,
    }),
    resultsVisibleToApplicants: boolean('results_visible_to_applicants')
      .notNull()
      .default(false),
    setupCompletedAt: timestamp('setup_completed_at', {
      mode: 'date',
      withTimezone: true,
    }),
    /** Jawaban mentah wizard setup, disimpan untuk riwayat. */
    setupAnswers: jsonb('setup_answers').$type<Record<string, unknown>>(),
    // CHECK: 1 <= min_choices <= max_choices.
    minChoices: integer('min_choices').notNull().default(1),
    maxChoices: integer('max_choices').notNull().default(3),
    allowRedirect: boolean('allow_redirect').notNull().default(false),
    scoringMode: varchar('scoring_mode', { length: 24 })
      .$type<ScoringMode>()
      .notNull()
      .default('skor'),
    statusMethod: varchar('status_method', { length: 32 })
      .$type<StatusMethod>()
      .notNull()
      .default('peringkat_kuota_minimum'),
    statusMinScore: integer('status_min_score').notNull().default(60),
    scoreSource: varchar('score_source', { length: 16 })
      .$type<ScoreSource>()
      .notNull()
      .default('gabungan'),
    /** Bobot nilai umum (0-100) untuk sumber gabungan; sisanya nilai divisi. */
    weightUmum: integer('weight_umum').notNull().default(50),
    ratingMin: integer('rating_min').notNull().default(1),
    ratingMax: integer('rating_max').notNull().default(5),
    minReviewers: integer('min_reviewers').notNull().default(1),
    blind: boolean('blind').notNull().default(false),
    allowEarlyAssessment: boolean('allow_early_assessment')
      .notNull()
      .default(false),
    visibilityDefault: boolean('visibility_default').notNull().default(false),
    // CHECK: assessor_mode dan results_access hanya bernilai konstanta di atas.
    /** S13: `umum` mencabut hak menilai Kadiv; penilai umum berasal dari S14. */
    assessorMode: varchar('assessor_mode', { length: 16 })
      .$type<AssessorMode>()
      .notNull()
      .default('keduanya'),
    /** S14: bagian organogram yang pemegang jabatannya menjadi penilai umum. */
    generalAssessorUnitId: varchar('general_assessor_unit_id', {
      length: 255,
    }).references(() => organizationUnit.id, { onDelete: 'set null' }),
    /** S15: false = kriteria gugur ditolak. */
    hasGugur: boolean('has_gugur').notNull().default(true),
    /** S16: true = Kadiv memutuskan dan bisa memveto; false = hanya admin. */
    headDecides: boolean('head_decides').notNull().default(true),
    /** S18: false = semua pilihan diproses sekaligus, bukan bertahap per urutan. */
    stagedPlacement: boolean('staged_placement').notNull().default(true),
    // CHECK: placement_method IN PLACEMENT_METHODS.
    placementMethod: varchar('placement_method', { length: 16 })
      .$type<PlacementMethod>()
      .notNull()
      .default('manual'),
    /** S20 */
    resultsAccess: varchar('results_access', { length: 16 })
      .$type<ResultsAccessMode>()
      .notNull()
      .default('admin_ketua'),
    /** S22: false = jalur closerec ditutup. */
    closerecEnabled: boolean('closerec_enabled').notNull().default(true),
    eligibilityMatch: varchar('eligibility_match', { length: 8 })
      .$type<EligibilityMatch>()
      .notNull()
      .default('all'),
    ...timestamps,
  },
  (table) => ({
    periodIdx: index('recruitment_period_idx').on(table.periodId),
    formUnique: uniqueIndex('recruitment_form_unique').on(table.formId),
  }),
);

/**
 * Draf wizard setup sebelum oprec ada: satu draf per (periode, pengguna).
 * Oprec baru dibuat di akhir wizard, jadi jawabannya disimpan di sini dan dihapus saat `createFromSetup` berhasil.
 */
export const recruitmentSetupDraft = createTable(
  'recruitment_setup_draft',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    periodId: varchar('period_id', { length: 255 })
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Jawaban wizard (`WizardState`), bentuknya dijaga klien. */
    state: jsonb('state').$type<Record<string, unknown>>().notNull(),
    /** Langkah terakhir yang dibuka, mis. 'S12a'. */
    step: varchar('step', { length: 8 }).notNull().default('S1'),
    /** 'steps' atau 'summary'. */
    phase: varchar('phase', { length: 16 }).notNull().default('steps'),
    ...timestamps,
  },
  (table) => ({
    periodUserUnique: uniqueIndex(
      'recruitment_setup_draft_period_user_unique',
    ).on(table.periodId, table.userId),
  }),
);

export const recruitmentWave = createTable(
  'recruitment_wave',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recruitmentId: varchar('recruitment_id', { length: 255 })
      .notNull()
      .references(() => recruitment.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 255 }).notNull(),
    // CHECK: ends_at > starts_at.
    startsAt: timestamp('starts_at', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    endsAt: timestamp('ends_at', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => ({
    recruitmentIdx: index('recruitment_wave_recruitment_idx').on(
      table.recruitmentId,
    ),
  }),
);

export const recruitmentEligibilityRule = createTable(
  'recruitment_eligibility_rule',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recruitmentId: varchar('recruitment_id', { length: 255 })
      .notNull()
      .references(() => recruitment.id, { onDelete: 'cascade' }),
    attribute: varchar('attribute', { length: 32 })
      .$type<EligibilityAttribute>()
      .notNull(),
    op: varchar('op', { length: 16 }).$type<EligibilityOperator>().notNull(),
    /** Bentuknya divalidasi Zod di oprec.type.ts menurut `op`. */
    value: jsonb('value').$type<unknown>().notNull(),
  },
  (table) => ({
    recruitmentIdx: index('recruitment_eligibility_rule_recruitment_idx').on(
      table.recruitmentId,
    ),
  }),
);

export const recruitmentDivision = createTable(
  'recruitment_division',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recruitmentId: varchar('recruitment_id', { length: 255 })
      .notNull()
      .references(() => recruitment.id, { onDelete: 'cascade' }),
    // Restrict: menghapus bagian/posisi yang sedang dibuka harus ditolak
    // sampai ia dikeluarkan dari oprec lebih dulu.
    unitId: varchar('unit_id', { length: 255 })
      .notNull()
      .references(() => organizationUnit.id, { onDelete: 'restrict' }),
    positionId: varchar('position_id', { length: 255 })
      .notNull()
      .references(() => organizationPosition.id, { onDelete: 'restrict' }),
    code: varchar('code', { length: 50 }),
    sortOrder: integer('sort_order').notNull().default(0),
    /** Naik tiap urutan prioritas disimpan; penyunting lain yang basi ditolak. */
    priorityVersion: integer('priority_version').notNull().default(0),
    /** Daftar prioritas dikunci (siap dipakai penempatan otomatis). */
    priorityLockedAt: timestamp('priority_locked_at', {
      mode: 'date',
      withTimezone: true,
    }),
    priorityLockedBy: varchar('priority_locked_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    /** Tautan grup LINE/WhatsApp untuk yang diterima; diisi Kadiv atau admin, tidak diperiksa keaktifannya. */
    groupInviteUrl: varchar('group_invite_url', { length: 500 }),
    /**
     * Tawaran bagi pendaftar yang belum diterima di mana pun: sampai waktu ini
     * mereka bisa menyatakan bersedia ditempatkan di divisi ini. Kosong = tidak ada tawaran.
     */
    offerClosesAt: timestamp('offer_closes_at', {
      mode: 'date',
      withTimezone: true,
    }),
  },
  (table) => ({
    unitIdx: index('recruitment_division_unit_idx').on(table.unitId),
    positionIdx: index('recruitment_division_position_idx').on(
      table.positionId,
    ),
    recruitmentUnitUnique: uniqueIndex(
      'recruitment_division_recruitment_unit_unique',
    ).on(table.recruitmentId, table.unitId),
  }),
);

export const recruitmentSectionBinding = createTable(
  'recruitment_section_binding',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recruitmentId: varchar('recruitment_id', { length: 255 })
      .notNull()
      .references(() => recruitment.id, { onDelete: 'cascade' }),
    formSectionId: varchar('form_section_id', { length: 255 })
      .notNull()
      .references(() => formSection.id, { onDelete: 'cascade' }),
    divisionId: varchar('division_id', { length: 255 })
      .notNull()
      .references(() => recruitmentDivision.id, { onDelete: 'cascade' }),
  },
  (table) => ({
    divisionIdx: index('recruitment_section_binding_division_idx').on(
      table.divisionId,
    ),
    bindingUnique: uniqueIndex('recruitment_section_binding_unique').on(
      table.recruitmentId,
      table.formSectionId,
      table.divisionId,
    ),
  }),
);

export const application = createTable(
  'application',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recruitmentId: varchar('recruitment_id', { length: 255 })
      .notNull()
      .references(() => recruitment.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    waveId: varchar('wave_id', { length: 255 }).references(
      () => recruitmentWave.id,
      { onDelete: 'set null' },
    ),
    // Null untuk closerec. Respons yang dihapus tidak boleh menghapus pendaftar.
    formSubmissionId: varchar('form_submission_id', {
      length: 255,
    }).references(() => formSubmission.id, { onDelete: 'set null' }),
    source: varchar('source', { length: 16 })
      .$type<ApplicationSource>()
      .notNull(),
    willingToMove: boolean('willing_to_move').notNull().default(false),
    submittedAt: timestamp('submitted_at', {
      mode: 'date',
      withTimezone: true,
    }),
    /** Tawaran yang diterima pendaftar (lihat `recruitmentDivision.offerClosesAt`). */
    offerDivisionId: varchar('offer_division_id', { length: 255 }).references(
      () => recruitmentDivision.id,
      { onDelete: 'set null' },
    ),
    offerAcceptedAt: timestamp('offer_accepted_at', {
      mode: 'date',
      withTimezone: true,
    }),
    ...timestamps,
  },
  (table) => ({
    userIdx: index('application_user_idx').on(table.userId),
    waveIdx: index('application_wave_idx').on(table.waveId),
    recruitmentUserUnique: uniqueIndex(
      'application_recruitment_user_unique',
    ).on(table.recruitmentId, table.userId),
    submissionUnique: uniqueIndex('application_form_submission_unique')
      .on(table.formSubmissionId)
      .where(sql`${table.formSubmissionId} IS NOT NULL`),
  }),
);

export const applicationChoice = createTable(
  'application_choice',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    applicationId: varchar('application_id', { length: 255 })
      .notNull()
      .references(() => application.id, { onDelete: 'cascade' }),
    divisionId: varchar('division_id', { length: 255 })
      .notNull()
      .references(() => recruitmentDivision.id, { onDelete: 'restrict' }),
    // 1..N; null untuk closerec atau pilihan yang dialihkan. CHECK rank >= 1.
    rank: integer('rank'),
    origin: varchar('origin', { length: 16 }).$type<ChoiceOrigin>().notNull(),
    // Cache; dihitung ulang dari penilaian pada fase berikutnya.
    score: numeric('score'),
    computedStatus: varchar('computed_status', {
      length: 16,
    }).$type<ComputedStatus>(),
    // Ditulis bersama computed_status; null bila lolos, belum lengkap, atau
    // dihitung sebelum kolom ini ada.
    statusReason: varchar('status_reason', {
      length: 16,
    }).$type<StatusReason>(),
    scoredAt: timestamp('scored_at', { mode: 'date', withTimezone: true }),
  },
  (table) => ({
    divisionIdx: index('application_choice_division_idx').on(table.divisionId),
    applicationDivisionUnique: uniqueIndex(
      'application_choice_application_division_unique',
    ).on(table.applicationId, table.divisionId),
    // Banyak baris dengan rank NULL boleh; yang berurutan harus unik.
    applicationRankUnique: uniqueIndex(
      'application_choice_application_rank_unique',
    )
      .on(table.applicationId, table.rank)
      .where(sql`${table.rank} IS NOT NULL`),
  }),
);

export const recruitmentRelations = relations(recruitment, ({ one, many }) => ({
  period: one(events, {
    fields: [recruitment.periodId],
    references: [events.id],
  }),
  form: one(form, { fields: [recruitment.formId], references: [form.id] }),
  waves: many(recruitmentWave),
  eligibilityRules: many(recruitmentEligibilityRule),
  divisions: many(recruitmentDivision),
  applications: many(application),
}));

export const recruitmentWaveRelations = relations(
  recruitmentWave,
  ({ one }) => ({
    recruitment: one(recruitment, {
      fields: [recruitmentWave.recruitmentId],
      references: [recruitment.id],
    }),
  }),
);

export const recruitmentEligibilityRuleRelations = relations(
  recruitmentEligibilityRule,
  ({ one }) => ({
    recruitment: one(recruitment, {
      fields: [recruitmentEligibilityRule.recruitmentId],
      references: [recruitment.id],
    }),
  }),
);

export const recruitmentDivisionRelations = relations(
  recruitmentDivision,
  ({ one, many }) => ({
    recruitment: one(recruitment, {
      fields: [recruitmentDivision.recruitmentId],
      references: [recruitment.id],
    }),
    unit: one(organizationUnit, {
      fields: [recruitmentDivision.unitId],
      references: [organizationUnit.id],
    }),
    position: one(organizationPosition, {
      fields: [recruitmentDivision.positionId],
      references: [organizationPosition.id],
    }),
    bindings: many(recruitmentSectionBinding),
  }),
);

export const recruitmentSectionBindingRelations = relations(
  recruitmentSectionBinding,
  ({ one }) => ({
    division: one(recruitmentDivision, {
      fields: [recruitmentSectionBinding.divisionId],
      references: [recruitmentDivision.id],
    }),
    section: one(formSection, {
      fields: [recruitmentSectionBinding.formSectionId],
      references: [formSection.id],
    }),
  }),
);

export const applicationRelations = relations(application, ({ one, many }) => ({
  recruitment: one(recruitment, {
    fields: [application.recruitmentId],
    references: [recruitment.id],
  }),
  user: one(users, { fields: [application.userId], references: [users.id] }),
  wave: one(recruitmentWave, {
    fields: [application.waveId],
    references: [recruitmentWave.id],
  }),
  submission: one(formSubmission, {
    fields: [application.formSubmissionId],
    references: [formSubmission.id],
  }),
  choices: many(applicationChoice),
}));

export const applicationChoiceRelations = relations(
  applicationChoice,
  ({ one }) => ({
    application: one(application, {
      fields: [applicationChoice.applicationId],
      references: [application.id],
    }),
    division: one(recruitmentDivision, {
      fields: [applicationChoice.divisionId],
      references: [recruitmentDivision.id],
    }),
  }),
);
