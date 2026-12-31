import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCallerFactory } from '~/server/api/trpc';
import {
  adminAudit,
  adminPermission,
  lembaga,
  lembagaMembership,
  mahasiswa,
  support,
  users,
  verifiedUsers,
} from '~/server/db/schema';
import {
  addMembership,
  createLembaga,
  createTestDb,
  createUser,
  resetDb,
} from '~/test/test-db';

import { adminRouter } from './admin';
import { adminConsoleRouter } from './admin-console';
import { adminOpsRouter } from './admin-ops';

// Daftar email darurat dibuat tetap agar tes tidak bergantung pada .env.
await vi.mock('~/env', () => ({
  env: { SUPERADMIN_EMAILS: ['darurat@test.local'], APP_ENV: 'development' },
}));

const { db, close } = createTestDb();

beforeEach(async () => {
  await resetDb(db);
});
afterAll(async () => {
  await close();
});

type Role = 'mahasiswa' | 'lembaga' | 'admin';

function ctxFor(actor: { id: string; role: Role } | null) {
  return {
    db,
    session: actor ? { user: { ...actor }, expires: '' } : null,
    headers: new Headers(),
  } as never;
}
const ops = (actor: { id: string; role: Role } | null) =>
  createCallerFactory(adminOpsRouter)(ctxFor(actor));
const console_ = (actor: { id: string; role: Role } | null) =>
  createCallerFactory(adminConsoleRouter)(ctxFor(actor));
const legacy = (actor: { id: string; role: Role } | null) =>
  createCallerFactory(adminRouter)(ctxFor(actor));

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
    return 'OK';
  } catch (error) {
    return (error as { code?: string }).code ?? 'ERROR';
  }
}

async function makeSuperadmin(email?: string) {
  const user = await createUser(db, {
    role: 'admin',
    ...(email ? { email } : {}),
  });
  return { id: user.id, role: 'admin' as const, email: user.email };
}

async function makeOperator(permissions: string[]) {
  const user = await createUser(db, { role: 'mahasiswa' });
  await db.insert(adminPermission).values({ userId: user.id, permissions });
  return { id: user.id, role: 'mahasiswa' as const };
}

async function auditActions() {
  const rows = await db.select({ action: adminAudit.action }).from(adminAudit);
  return rows.map((row) => row.action);
}

describe('otorisasi kelola Superadmin', () => {
  it('Operator dengan semua izin tetap ditolak', async () => {
    const op = await makeOperator([
      'accounts.write',
      'accounts.roles',
      'access.write',
    ]);
    const target = await createUser(db);
    expect(await codeOf(ops(op).superadminList())).toBe('FORBIDDEN');
    expect(
      await codeOf(
        ops(op).superadminAdd({
          identifier: target.email,
          confirmEmail: target.email,
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('anonim ditolak 401, lembaga dan mahasiswa 403', async () => {
    expect(await codeOf(ops(null).superadminList())).toBe('UNAUTHORIZED');
    const user = await createUser(db, { role: 'lembaga' });
    expect(
      await codeOf(ops({ id: user.id, role: 'lembaga' }).superadminList()),
    ).toBe('FORBIDDEN');
  });

  it('token admin lama ditolak bila peran di basis data sudah diturunkan', async () => {
    const stale = await createUser(db, { role: 'mahasiswa' });
    expect(
      await codeOf(ops({ id: stale.id, role: 'admin' }).superadminList()),
    ).toBe('FORBIDDEN');
  });

  it('Superadmin berhasil menambah, tercatat di audit', async () => {
    const actor = await makeSuperadmin();
    const target = await createUser(db);
    expect(
      await codeOf(
        ops(actor).superadminAdd({
          identifier: target.email,
          confirmEmail: target.email,
        }),
      ),
    ).toBe('OK');
    const [row] = await db.select().from(users).where(eq(users.id, target.id));
    expect(row?.role).toBe('admin');
    expect(await auditActions()).toContain('superadmin_add');
  });

  it('menambah tanpa mengetik ulang email yang benar ditolak', async () => {
    const actor = await makeSuperadmin();
    const target = await createUser(db);
    expect(
      await codeOf(
        ops(actor).superadminAdd({
          identifier: target.email,
          confirmEmail: 'salah@x.id',
        }),
      ),
    ).toBe('BAD_REQUEST');
    const [row] = await db.select().from(users).where(eq(users.id, target.id));
    expect(row?.role).toBe('mahasiswa');
  });
});

describe('menurunkan Superadmin', () => {
  it('tidak boleh menurunkan diri sendiri', async () => {
    const actor = await makeSuperadmin();
    expect(
      await codeOf(
        ops(actor).superadminRemove({
          userId: actor.id,
          confirmEmail: actor.email,
        }),
      ),
    ).toBe('BAD_REQUEST');
  });

  it('akun darurat tidak dapat diturunkan', async () => {
    const actor = await makeSuperadmin();
    const emergency = await makeSuperadmin('darurat@test.local');
    expect(
      await codeOf(
        ops(actor).superadminRemove({
          userId: emergency.id,
          confirmEmail: emergency.email,
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('berhasil dengan konfirmasi benar dan tercatat', async () => {
    const actor = await makeSuperadmin();
    const target = await makeSuperadmin();
    expect(
      await codeOf(
        ops(actor).superadminRemove({
          userId: target.id,
          confirmEmail: 'x@y.id',
        }),
      ),
    ).toBe('BAD_REQUEST');
    expect(
      await codeOf(
        ops(actor).superadminRemove({
          userId: target.id,
          confirmEmail: target.email.toUpperCase(),
        }),
      ),
    ).toBe('OK');
    const [row] = await db.select().from(users).where(eq(users.id, target.id));
    expect(row?.role).toBe('mahasiswa');
    expect(await auditActions()).toContain('superadmin_remove');
  });

  it('Superadmin yang punya baris lembaga diturunkan menjadi lembaga', async () => {
    const actor = await makeSuperadmin();
    const target = await makeSuperadmin();
    await db.insert(lembaga).values({
      name: 'HMX',
      type: 'Himpunan',
      userId: target.id,
    } as never);
    await ops(actor).superadminRemove({
      userId: target.id,
      confirmEmail: target.email,
    });
    const [row] = await db.select().from(users).where(eq(users.id, target.id));
    expect(row?.role).toBe('lembaga');
  });
});

describe('peran diperiksa ulang ke basis data (token lama ditolak)', () => {
  it('Superadmin diturunkan: prosedur Superadmin, console, dan legacy ditolak', async () => {
    const actor = await makeSuperadmin();
    const stale = { id: actor.id, role: 'admin' as const };
    // Sebelum diturunkan semua lolos.
    expect(await codeOf(ops(stale).superadminList())).toBe('OK');
    expect(await codeOf(console_(stale).stats())).toBe('OK');
    expect(
      await codeOf(legacy(stale).uploadAlumniCsv({ nims: [13523001] })),
    ).toBe('OK');

    await db
      .update(users)
      .set({ role: 'mahasiswa' })
      .where(eq(users.id, actor.id));

    expect(await codeOf(ops(stale).superadminList())).toBe('FORBIDDEN');
    expect(
      await codeOf(
        ops(stale).lembagaCreate({
          name: 'X',
          type: 'Himpunan',
          email: 'x@gmail.com',
        }),
      ),
    ).toBe('FORBIDDEN');
    expect(await codeOf(console_(stale).stats())).toBe('FORBIDDEN');
    expect(await codeOf(console_(stale).usersList({}))).toBe(
      'FORBIDDEN',
    );
    expect(
      await codeOf(legacy(stale).uploadAlumniCsv({ nims: [13523001] })),
    ).toBe('FORBIDDEN');
    expect(await console_(stale).myAdminPermissions()).toEqual({
      permissions: [],
      expiresAt: null,
    });
  });

  it('Operator dicabut izinnya: panggilan berikutnya ditolak', async () => {
    const op = await makeOperator([
      'accounts.read',
      'alumni.write',
      'lembaga.write',
    ]);
    expect(await codeOf(console_(op).stats())).toBe('OK');
    expect(await codeOf(legacy(op).uploadAlumniCsv({ nims: [13523001] }))).toBe(
      'OK',
    );

    await db
      .update(adminPermission)
      .set({ revokedAt: new Date() })
      .where(eq(adminPermission.userId, op.id));

    expect(await codeOf(console_(op).stats())).toBe('FORBIDDEN');
    expect(await codeOf(legacy(op).uploadAlumniCsv({ nims: [13523001] }))).toBe(
      'FORBIDDEN',
    );
    expect(await codeOf(ops(op).verifiedEmailList())).toBe('FORBIDDEN');
  });

  it('Operator dengan izin kedaluwarsa ditolak', async () => {
    const op = await makeOperator(['accounts.read']);
    await db
      .update(adminPermission)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(adminPermission.userId, op.id));
    expect(await codeOf(console_(op).stats())).toBe('FORBIDDEN');
  });
});

describe('userUpdate tidak lagi membuka eskalasi ke Superadmin', () => {
  it('Operator accounts.roles tidak bisa menjadikan siapa pun Superadmin', async () => {
    const op = await makeOperator(['accounts.write', 'accounts.roles']);
    const target = await createUser(db);
    expect(
      await codeOf(
        console_(op).userUpdate({
          userId: target.id,
          role: 'admin',
          confirmEmail: target.email,
        }),
      ),
    ).toBe('FORBIDDEN');
    expect(
      await codeOf(
        console_(op).userUpdate({
          userId: op.id,
          role: 'admin',
          confirmEmail: 'x@y.id',
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('Operator tidak bisa mengubah email atau role Superadmin', async () => {
    const op = await makeOperator(['accounts.write', 'accounts.roles']);
    const admin = await makeSuperadmin();
    expect(
      await codeOf(
        console_(op).userUpdate({ userId: admin.id, email: 'ambil@alih.id' }),
      ),
    ).toBe('FORBIDDEN');
    expect(
      await codeOf(
        console_(op).userUpdate({
          userId: admin.id,
          role: 'mahasiswa',
          confirmEmail: admin.email,
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('perubahan role wajib mengetik ulang email', async () => {
    const op = await makeOperator(['accounts.write', 'accounts.roles']);
    const target = await createUser(db);
    expect(
      await codeOf(
        console_(op).userUpdate({ userId: target.id, role: 'lembaga' }),
      ),
    ).toBe('BAD_REQUEST');
    expect(
      await codeOf(
        console_(op).userUpdate({
          userId: target.id,
          role: 'lembaga',
          confirmEmail: target.email,
        }),
      ),
    ).toBe('OK');
  });
});

describe('buat lembaga', () => {
  const input = {
    name: 'HMIF',
    type: 'Himpunan' as const,
    acronym: 'HMIF',
    email: 'hmif@gmail.com',
  };

  it('mahasiswa dan Operator tanpa lembaga.write ditolak', async () => {
    const student = await createUser(db);
    expect(
      await codeOf(
        ops({ id: student.id, role: 'mahasiswa' }).lembagaCreate(input),
      ),
    ).toBe('FORBIDDEN');
    const op = await makeOperator(['accounts.write']);
    expect(await codeOf(ops(op).lembagaCreate(input))).toBe('FORBIDDEN');
  });

  it('Operator lembaga.write membuat akun, lembaga, dan email terverifikasi sekaligus', async () => {
    const op = await makeOperator(['lembaga.write']);
    const created = await ops(op).lembagaCreate(input);
    const [account] = await db
      .select()
      .from(users)
      .where(eq(users.email, input.email));
    expect(account?.role).toBe('lembaga');
    const [row] = await db
      .select()
      .from(lembaga)
      .where(eq(lembaga.id, created.id));
    expect(row?.userId).toBe(account?.id);
    const verified = await db
      .select()
      .from(verifiedUsers)
      .where(eq(verifiedUsers.email, input.email));
    expect(verified).toHaveLength(1);
    expect(await auditActions()).toContain('lembaga_create');
  });

  it('email yang sudah dipakai ditolak tanpa membuat data setengah jadi', async () => {
    const op = await makeOperator(['lembaga.write']);
    await ops(op).lembagaCreate(input);
    expect(await codeOf(ops(op).lembagaCreate(input))).toBe('CONFLICT');
    expect(await db.select().from(lembaga)).toHaveLength(1);
  });
});

describe('email terverifikasi', () => {
  it('butuh accounts.write', async () => {
    const op = await makeOperator(['accounts.read']);
    expect(
      await codeOf(ops(op).verifiedEmailAdd({ email: 'a@gmail.com' })),
    ).toBe('FORBIDDEN');
    expect(await codeOf(ops(op).verifiedEmailList())).toBe('FORBIDDEN');
  });

  it('tambah, duplikat, hapus; akun pemilik email tidak ikut terhapus', async () => {
    const op = await makeOperator(['accounts.write']);
    const owner = await createUser(db, { email: 'owner@gmail.com' });
    await ops(op).verifiedEmailAdd({ email: 'Owner@Gmail.com' });
    expect(
      await codeOf(ops(op).verifiedEmailAdd({ email: 'owner@gmail.com' })),
    ).toBe('CONFLICT');
    await ops(op).verifiedEmailRemove({ email: 'owner@gmail.com' });
    expect(await db.select().from(verifiedUsers)).toHaveLength(0);
    expect(
      await db.select().from(users).where(eq(users.id, owner.id)),
    ).toHaveLength(1);
    expect(
      await codeOf(ops(op).verifiedEmailRemove({ email: 'owner@gmail.com' })),
    ).toBe('NOT_FOUND');
    expect(await auditActions()).toEqual(
      expect.arrayContaining(['verified_email_add', 'verified_email_remove']),
    );
  });
});

describe('impor alumni', () => {
  it('butuh alumni.write', async () => {
    const op = await makeOperator(['accounts.write']);
    expect(await codeOf(legacy(op).uploadAlumniCsv({ nims: [13523001] }))).toBe(
      'FORBIDDEN',
    );
    const student = await createUser(db);
    expect(
      await codeOf(
        legacy({ id: student.id, role: 'mahasiswa' }).uploadAlumniCsv({
          nims: [13523001],
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('Operator alumni.write menandai alumni, sisanya pending, dan tercatat', async () => {
    const op = await makeOperator(['alumni.write']);
    const student = await createUser(db);
    await db.insert(mahasiswa).values({
      userId: student.id,
      nim: 13523001,
      jurusan: 'Teknik Informatika',
      angkatan: 2023,
    });
    const result = await legacy(op).uploadAlumniCsv({
      nims: [13523001, 13523002],
    });
    expect(result).toMatchObject({ updatedCount: 1, pendingCount: 1 });
    const [m] = await db
      .select()
      .from(mahasiswa)
      .where(eq(mahasiswa.userId, student.id));
    expect(m?.status).toBe('alumni');
    expect(await auditActions()).toContain('alumni_import');
  });

  it('NIM bukan 8 digit ditolak', async () => {
    const actor = await makeSuperadmin();
    expect(await codeOf(legacy(actor).uploadAlumniCsv({ nims: [123] }))).toBe(
      'BAD_REQUEST',
    );
  });
});

describe('membershipUpsert', () => {
  async function setup() {
    const actor = await makeSuperadmin();
    const owner = await createUser(db, { role: 'lembaga' });
    const l = await createLembaga(db, owner.id);
    const student = await createUser(db);
    const rows = () =>
      db
        .select({
          status: lembagaMembership.status,
          endedAt: lembagaMembership.endedAt,
        })
        .from(lembagaMembership)
        .where(eq(lembagaMembership.userId, student.id));
    return { actor, lembagaId: l.id, userId: student.id, rows };
  }

  it('mengakhiri keanggotaan aktif mengisi endedAt', async () => {
    const s = await setup();
    await addMembership(db, s.lembagaId, s.userId);

    await console_(s.actor).membershipUpsert({
      userId: s.userId,
      lembagaId: s.lembagaId,
      status: 'keluar',
    });

    const [row] = await s.rows();
    expect(row!.status).toBe('keluar');
    expect(row!.endedAt).not.toBeNull();
  });

  it('mencatat keanggotaan yang sudah keluar mengisi endedAt', async () => {
    const s = await setup();

    await console_(s.actor).membershipUpsert({
      userId: s.userId,
      lembagaId: s.lembagaId,
      status: 'keluar',
    });

    const [row] = await s.rows();
    expect(row!.status).toBe('keluar');
    expect(row!.endedAt).not.toBeNull();
  });

  it('keanggotaan aktif tidak menyimpan endedAt', async () => {
    const s = await setup();

    await console_(s.actor).membershipUpsert({
      userId: s.userId,
      lembagaId: s.lembagaId,
      status: 'aktif',
      endedAt: new Date('2026-01-01'),
    });

    const [row] = await s.rows();
    expect(row!.status).toBe('aktif');
    expect(row!.endedAt).toBeNull();
  });
});

describe('setReportStatus', () => {
  async function reportWith(
    status: (typeof support.$inferInsert)['status'] & string,
  ) {
    const id = crypto.randomUUID();
    await db
      .insert(support)
      .values({ id, subject: 'Uji', description: 'Uji', status });
    return id;
  }
  async function statusOf(id: string) {
    const [row] = await db
      .select({ status: support.status })
      .from(support)
      .where(eq(support.id, id));
    return row!.status;
  }
  async function errorOf(promise: Promise<unknown>) {
    try {
      await promise;
      return null;
    } catch (error) {
      const e = error as { code?: string; message?: string };
      return { code: e.code, message: e.message };
    }
  }

  it('maju, boleh melompat', async () => {
    const actor = await makeSuperadmin();
    const id = await reportWith('Reported');
    const out = await legacy(actor).setReportStatus({ id, status: 'Resolved' });
    expect(out.message).toBe('Status laporan berhasil diperbarui');
    expect(await statusOf(id)).toBe('Resolved');
  });

  it('mundur ditolak dengan pesan yang sama', async () => {
    const actor = await makeSuperadmin();
    const id = await reportWith('Resolved');
    expect(
      await errorOf(legacy(actor).setReportStatus({ id, status: 'Reported' })),
    ).toEqual({
      code: 'BAD_REQUEST',
      message:
        'Tidak dapat mengubah status laporan mundur dari Resolved ke Reported',
    });
    expect(await statusOf(id)).toBe('Resolved');
  });

  it('status yang sama berhasil tanpa perubahan', async () => {
    const actor = await makeSuperadmin();
    const id = await reportWith('Reported');
    const out = await legacy(actor).setReportStatus({ id, status: 'Reported' });
    expect(out.message).toBe(
      'Status laporan sudah diatur ke nilai yang diinginkan',
    );
  });

  it('laporan yang tidak ada NOT_FOUND', async () => {
    const actor = await makeSuperadmin();
    expect(
      (
        await errorOf(
          legacy(actor).setReportStatus({
            id: 'tidak-ada',
            status: 'Resolved',
          }),
        )
      )?.code,
    ).toBe('NOT_FOUND');
  });

  it('laporan berstatus lama tetap ditemukan dan bisa dipindahkan', async () => {
    const actor = await makeSuperadmin();
    const ids = [
      await reportWith('Open'),
      await reportWith('Closed'),
      await reportWith('Backlog'),
    ];
    await reportWith('Draft');
    const { reports } = await legacy(actor).getAllReportsAdmin({});
    expect(new Set(reports.map((r) => r.id))).toEqual(new Set(ids));

    const targets = ['Reported', 'In Progress', 'Resolved'] as const;
    await Promise.all(
      ids.map((id, i) =>
        legacy(actor).setReportStatus({ id, status: targets[i]! }),
      ),
    );
    expect([
      await statusOf(ids[0]!),
      await statusOf(ids[1]!),
      await statusOf(ids[2]!),
    ]).toEqual([...targets]);
  });

  it('status di luar papan ditolak', async () => {
    const actor = await makeSuperadmin();
    const id = await reportWith('Reported');
    const errors = await Promise.all(
      (['Open', 'Closed', 'Backlog'] as const).map((status) =>
        // @ts-expect-error status lama sengaja dikirim untuk diuji
        errorOf(legacy(actor).setReportStatus({ id, status })),
      ),
    );
    expect(errors.map((e) => e?.code)).toEqual([
      'BAD_REQUEST',
      'BAD_REQUEST',
      'BAD_REQUEST',
    ]);
    expect(await statusOf(id)).toBe('Reported');
  });
});

describe('jumlah anggota lembaga', () => {
  it('simpan lembaga tidak menimpa hitungan trigger', async () => {
    const admin = await makeSuperadmin();
    const owner = await createUser(db, { role: 'lembaga' });
    const org = await createLembaga(db, owner.id);
    const member = await createUser(db);
    await addMembership(db, org.id, member.id);

    // Klien lama masih mengirim jumlah yang dibacanya sebelum anggota masuk.
    const staleInput = {
      lembagaId: org.id,
      name: 'Nama baru',
      memberCount: 0,
    };
    await console_(admin).lembagaUpdate(staleInput);

    const [row] = await db
      .select({ name: lembaga.name, memberCount: lembaga.memberCount })
      .from(lembaga)
      .where(eq(lembaga.id, org.id));
    expect(row).toEqual({ name: 'Nama baru', memberCount: 1 });
  });
});
