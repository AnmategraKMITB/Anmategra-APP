/** Akun: pengguna, sesi, mahasiswa, hak akses, laporan, dan notifikasi. */
import { relations, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { type AdapterAccount } from 'next-auth/adapters';

import { createTable, timestamps } from './dasar';
import { events } from './kegiatan';
import {
  associationRequests,
  associationRequestsLembaga,
  keanggotaan,
  lembaga,
  riwayatKepanitiaan,
  riwayatOrganisasi,
} from './lembaga';
import { recruitment } from './oprec';
import {
  bestStaffKegiatan,
  bestStaffLembaga,
  nilaiProfilKegiatan,
  nilaiProfilLembaga,
} from './rapor';

export const roleEnum = pgEnum('role', ['admin', 'lembaga', 'mahasiswa']);

export const users = createTable('user', {
  id: varchar('id', { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: varchar('name', { length: 255 }),
  email: varchar('email', { length: 255 }).notNull().unique(),
  emailVerified: timestamp('email_verified', {
    mode: 'date',
    withTimezone: true,
  }).default(sql`CURRENT_TIMESTAMP`),
  image: varchar('image', { length: 255 }),
  role: roleEnum('role').notNull().default('mahasiswa'),
  /** Akun demo; hanya boleh login lewat kredensial saat APP_ENV=demo. */
  isDemo: boolean('is_demo').notNull().default(false),
  /** Disembunyikan dari daftar publik, tetapi tetap terlihat admin. */
  hiddenAt: timestamp('hidden_at', { mode: 'date', withTimezone: true }),
  ...timestamps,
});

/**
 * Akses sementara (email kontak + NIM + KTM) untuk mahasiswa yang akun ITB-nya
 * bermasalah. Satu baris = satu klaim NIM oleh satu Gmail, berlaku singkat
 * (`expiresAt`) dan hanya boleh dipakai mengisi form. Login Microsoft yang
 * berhasil mencabut semua klaim aktif milik user itu.
 */
export const altLoginClaim = createTable(
  'alt_login_claim',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    nim: integer('nim').notNull(),
    /**
     * Email yang diketik pemohon. Tidak diverifikasi: hanya label kontak untuk
     * admin, tidak pernah dipakai sebagai identitas sesi.
     */
    contactEmail: varchar('contact_email', { length: 255 }).notNull(),
    /** SHA-256 dari rahasia acak yang hanya dipegang browser pengaju; mengikat sesi ke klaim. */
    secretHash: varchar('secret_hash', { length: 64 }).notNull(),
    /** Tautan KTM (`FileAnswerItem`); dikosongkan otomatis setelah 7 hari. */
    ktm: jsonb('ktm').$type<Record<string, unknown>>(),
    ip: varchar('ip', { length: 64 }),
    /** Ditandai bila NIM yang sama diklaim Gmail lain pada hari yang sama. */
    disputed: boolean('disputed').notNull().default(false),
    /** Klaim bersengketa baru berlaku setelah admin menyetujui. */
    approvedAt: timestamp('approved_at', { mode: 'date', withTimezone: true }),
    approvedBy: varchar('approved_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    /** Klaim biasa: 6 jam sejak diajukan. Klaim bersengketa: 6 jam sejak disetujui. */
    expiresAt: timestamp('expires_at', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    revokedAt: timestamp('revoked_at', { mode: 'date', withTimezone: true }),
    /** 'admin' | 'login-microsoft' | 'diganti-klaim-baru' | 'sengketa-kalah' */
    revokedReason: varchar('revoked_reason', { length: 64 }),
    revokedBy: varchar('revoked_by', { length: 255 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    created_at: timestamp('created_at', {
      mode: 'date',
      withTimezone: true,
    })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index('alt_login_claim_contact_email_idx').on(t.contactEmail),
    index('alt_login_claim_user_idx').on(t.userId),
    index('alt_login_claim_nim_idx').on(t.nim),
  ],
);

/** Jejak audit tindakan backoffice; append-only dari UI. */
export const adminAudit = createTable(
  'admin_audit',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    actorId: varchar('actor_id', { length: 255 })
      .notNull()
      .references(() => users.id),
    action: varchar('action', { length: 64 }).notNull(),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: varchar('entity_id', { length: 255 }),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ip: varchar('ip', { length: 64 }),
    created_at: timestamp('created_at', {
      mode: 'date',
      withTimezone: true,
    })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    actorIdx: index('admin_audit_actor_idx').on(table.actorId),
    createdIdx: index('admin_audit_created_idx').on(table.created_at),
  }),
);

export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  keanggotaan: many(keanggotaan),
  associationRequests: many(associationRequests),
  associationRequestsLembaga: many(associationRequestsLembaga),
  support: many(support),
  supportReplies: many(supportReplies),
  notifications: many(notifications),
  lembaga: many(lembaga),
  riwayatOrganisasi: many(riwayatOrganisasi),
  riwayatKepanitiaan: many(riwayatKepanitiaan),
}));

export const accounts = createTable(
  'account',
  {
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 255 })
      .$type<AdapterAccount['type']>()
      .notNull(),
    provider: varchar('provider', { length: 255 }).notNull(),
    providerAccountId: varchar('provider_account_id', {
      length: 255,
    }).notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: varchar('token_type', { length: 255 }),
    scope: varchar('scope', { length: 255 }),
    id_token: text('id_token'),
    session_state: varchar('session_state', { length: 255 }),
  },
  (account) => ({
    compoundKey: primaryKey({
      columns: [account.provider, account.providerAccountId],
    }),
    userIdIdx: index('account_user_id_idx').on(account.userId),
  }),
);

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const sessions = createTable(
  'session',
  {
    sessionToken: varchar('session_token', { length: 255 })
      .notNull()
      .primaryKey(),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id),
    expires: timestamp('expires', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
  },
  (session) => ({
    userIdIdx: index('session_user_id_idx').on(session.userId),
  }),
);

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const verificationTokens = createTable(
  'verification_token',
  {
    identifier: varchar('identifier', { length: 255 }).notNull(),
    token: varchar('token', { length: 255 }).notNull(),
    expires: timestamp('expires', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
  },
  (vt) => ({
    compoundKey: primaryKey({ columns: [vt.identifier, vt.token] }),
  }),
);

export const mahasiswaStatusEnum = pgEnum('mahasiswa_status', [
  'aktif',
  'alumni',
]);

export const mahasiswa = createTable('mahasiswa', {
  userId: varchar('user_id', { length: 255 })
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  nim: integer('nim').notNull(),
  nimTpb: integer('nim_tpb'),
  nama: varchar('nama', { length: 255 }), // redundant column for performance
  jurusan: varchar('jurusan', { length: 255 }).notNull(),
  angkatan: integer('angkatan').notNull(),
  lineId: varchar('line_id', { length: 255 }),
  whatsapp: varchar('whatsapp', { length: 255 }),
  raporVisible: boolean('rapor_visible').notNull().default(true),
  // Visibilitas kontak bagi mahasiswa lain. Pemilik akun, Superadmin, Operator
  // (accounts.read), serta Owner/Admin yang mengelola lembaga atau kegiatan
  // tempat mahasiswa ini terlibat selalu dapat melihat, apa pun nilainya.
  showWhatsapp: boolean('show_whatsapp').notNull().default(false),
  showLine: boolean('show_line').notNull().default(false),
  showEmail: boolean('show_email').notNull().default(false),
  status: mahasiswaStatusEnum('status').notNull().default('aktif'),
  ...timestamps,
});

// Alumni CSV upload fallback: NIM lulus yang belum punya akun terdaftar.
// Diterapkan otomatis (lalu dihapus) saat mahasiswa dengan NIM ini sign-in pertama kali.
export const alumniPending = createTable(
  'alumni_pending',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    nim: integer('nim').notNull(),
    wisudaBatch: varchar('wisuda_batch', { length: 100 }),
    uploadedBy: varchar('uploaded_by', { length: 255 })
      .notNull()
      .references(() => users.id),
    ...timestamps,
  },
  (table) => ({
    nimUnique: uniqueIndex('alumni_pending_nim_unique').on(table.nim),
  }),
);

export const mahasiswaRelations = relations(mahasiswa, ({ one, many }) => ({
  users: one(users, {
    fields: [mahasiswa.userId],
    references: [users.id],
  }),

  bestStaffKegiatan: many(bestStaffKegiatan),
  bestStaffLembaga: many(bestStaffLembaga),
  nilaiProfilKegiatan: many(nilaiProfilKegiatan),
  nilaiProfilLembaga: many(nilaiProfilLembaga),
}));

// Enum for support ticket status
export const supportStatusEnum = pgEnum('support_status', [
  'Open',
  'In Progress',
  'Resolved',
  'Closed',
  'Draft',
  'Backlog',
  'Reported',
]);

export const supportUrgentEnum = pgEnum('support_urgent', [
  'Low',
  'Medium',
  'High',
]);

// Enum for notification type
export const notificationTypeEnum = pgEnum('notification_type', [
  'Association Request',
  'System',
]);

// Support Ticket Table
export const support = createTable('support', {
  id: varchar('id', { length: 255 }).primaryKey(),
  user_id: varchar('user_id', { length: 255 }).references(() => users.id),
  subject: varchar('subject', { length: 255 }).notNull(),
  urgent: supportUrgentEnum('urgent').notNull().default('Low'),
  description: text('description').notNull(),
  status: supportStatusEnum('status').notNull().default('Draft'),
  attachment: varchar('attachment', { length: 255 }),
  ...timestamps,
});

// Support Reply Table
export const supportReplies = createTable('support_reply', {
  reply_id: varchar('reply_id', { length: 255 }).primaryKey(),
  user_id: varchar('user_id', { length: 255 }).references(() => users.id),
  support_id: varchar('support_id', { length: 255 }).references(
    () => support.id,
  ),
  text: text('text').notNull(),
  ...timestamps,
});

// Notification Table
export const notifications = createTable(
  'notification',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    user_id: varchar('user_id', { length: 255 }).references(() => users.id),
    title: varchar('title', { length: 255 }).notNull(),
    content: text('content').notNull(),
    type: notificationTypeEnum('type').notNull(),
    read: boolean('read').notNull().default(false),
    // Pemberitahuan hasil oprec: satu per (pengguna, oprec, jenis).
    recruitmentId: varchar('recruitment_id', { length: 255 }).references(
      () => recruitment.id,
      { onDelete: 'cascade' },
    ),
    /** `manual` = pesan bebas dari pengelola oprec; boleh dikirim berulang. */
    kind: varchar('kind', { length: 32 }),
    // Tautan relatif yang dibuka dari Inbox.
    links: jsonb('links').$type<{ label: string; href: string }[]>(),
    ...timestamps,
  },
  (table) => ({
    recruitmentKindUnique: uniqueIndex(
      'notification_user_recruitment_kind_unique',
    )
      .on(table.user_id, table.recruitmentId, table.kind)
      .where(
        sql`${table.recruitmentId} IS NOT NULL AND (${table.kind} IS NULL OR ${table.kind} <> 'manual')`,
      ),
  }),
);

// Relations for Support
export const supportRelations = relations(support, ({ many, one }) => ({
  replies: many(supportReplies),
  user: one(users, {
    fields: [support.user_id],
    references: [users.id],
  }),
}));

// Relations for Support Replies
export const supportRepliesRelations = relations(supportReplies, ({ one }) => ({
  support: one(support, {
    fields: [supportReplies.support_id],
    references: [support.id],
  }),
  user: one(users, {
    fields: [supportReplies.user_id],
    references: [users.id],
  }),
}));

// Relations for Notifications
export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.user_id],
    references: [users.id],
  }),
}));

// Verified Users table
export const verifiedUsers = createTable('verified_user', {
  id: varchar('id', { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  email: varchar('email', { length: 255 }).notNull(),
});

// Admin Grant (Owner/Admin Lembaga & Kepanitiaan) - RO-03
//
// Owner Lembaga tetap akun `lembaga` existing (lembaga.userId). Admin adalah
// akun existing lain (biasanya role 'mahasiswa') yang di-grant akses kelola
// lembaga/event tertentu tanpa mengubah role top-level mereka.
export const adminGrantStatusEnum = pgEnum('admin_grant_status', [
  'active',
  'revoked',
]);

// Hibah akses menggantikan lembaga_admin dan event_admin (migrasi 0031).
// Scope: satu lembaga ATAU satu periode (CHECK access_grant_scope_xor ditulis
// tangan di migrasi, drizzle-kit tidak bisa membuatnya). `propagate` hanya
// berarti untuk scope lembaga: true = menjangkau semua lembaga turunan lewat
// lembaga.parent_id. `features` berisi kunci fitur; 'admin' = semua kemampuan
// admin yang ada sekarang. `can_grant`, `parent_grant_id`, `cascade_revoke`
// disiapkan untuk pendelegasian ulang dan belum dipakai kode.
export const accessGrant = createTable(
  'access_grant',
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
      { onDelete: 'cascade' },
    ),
    periodId: varchar('period_id', { length: 255 }).references(
      () => events.id,
      { onDelete: 'cascade' },
    ),
    propagate: boolean('propagate').notNull().default(false),
    features: text('features')
      .array()
      .notNull()
      .default(sql`ARRAY['admin']::text[]`),
    canGrant: boolean('can_grant').notNull().default(false),
    parentGrantId: varchar('parent_grant_id', { length: 255 }).references(
      (): AnyPgColumn => accessGrant.id,
      { onDelete: 'set null' },
    ),
    cascadeRevoke: boolean('cascade_revoke').notNull().default(false),
    status: adminGrantStatusEnum('status').notNull().default('active'),
    // Nullable: hibah hasil migrasi tidak punya pemberi.
    grantedBy: varchar('granted_by', { length: 255 }).references(
      () => users.id,
    ),
    revokedAt: timestamp('revoked_at', {
      mode: 'date',
      withTimezone: true,
    }),
    revokedBy: varchar('revoked_by', { length: 255 }).references(
      () => users.id,
    ),
    ...timestamps,
  },
  (table) => ({
    userIdx: index('access_grant_user_idx').on(table.userId),
    lembagaIdx: index('access_grant_lembaga_idx').on(table.lembagaId),
    periodIdx: index('access_grant_period_idx').on(table.periodId),
    parentIdx: index('access_grant_parent_idx').on(table.parentGrantId),
    // Satu hibah per (penerima, scope); mencabut lalu memberi lagi memakai ulang barisnya.
    lembagaUserUnique: uniqueIndex('access_grant_lembaga_user_unique')
      .on(table.lembagaId, table.userId)
      .where(sql`${table.lembagaId} IS NOT NULL`),
    periodUserUnique: uniqueIndex('access_grant_period_user_unique')
      .on(table.periodId, table.userId)
      .where(sql`${table.periodId} IS NOT NULL`),
  }),
);

export const accessGrantRelations = relations(accessGrant, ({ one }) => ({
  user: one(users, {
    fields: [accessGrant.userId],
    references: [users.id],
  }),
  lembaga: one(lembaga, {
    fields: [accessGrant.lembagaId],
    references: [lembaga.id],
  }),
  period: one(events, {
    fields: [accessGrant.periodId],
    references: [events.id],
  }),
}));

/**
 * Izin operator admin console. Terpisah dari `access_grant` karena izin ini
 * bersifat global (tidak terikat lembaga/periode) dan mengatur menu/aksi di
 * `/admin`, bukan akses ke data lembaga.
 */
export const adminPermission = createTable(
  'admin_permission',
  {
    id: varchar('id', { length: 255 })
      .notNull()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: varchar('user_id', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    permissions: text('permissions')
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    expiresAt: timestamp('expires_at', {
      mode: 'date',
      withTimezone: true,
    }),
    grantedBy: varchar('granted_by', { length: 255 }).references(
      () => users.id,
    ),
    revokedAt: timestamp('revoked_at', {
      mode: 'date',
      withTimezone: true,
    }),
    revokedBy: varchar('revoked_by', { length: 255 }).references(
      () => users.id,
    ),
    ...timestamps,
  },
  (table) => ({
    userUnique: uniqueIndex('admin_permission_user_unique').on(table.userId),
    activeIdx: index('admin_permission_active_idx').on(
      table.revokedAt,
      table.expiresAt,
    ),
  }),
);

export const adminPermissionRelations = relations(
  adminPermission,
  ({ one }) => ({
    user: one(users, {
      fields: [adminPermission.userId],
      references: [users.id],
    }),
  }),
);
