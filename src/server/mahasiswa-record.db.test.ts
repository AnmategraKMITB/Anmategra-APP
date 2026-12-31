/** Status alumni dari CSV wisuda pada semua jalur pembuatan mahasiswa (#314). */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminRouter } from '~/server/api/routers/admin';
import { adminConsoleRouter } from '~/server/api/routers/admin-console';
import { eventRouter } from '~/server/api/routers/event';
import { lembagaRouter } from '~/server/api/routers/lembaga';
import { createCallerFactory } from '~/server/api/trpc';
import { alumniPending, mahasiswa, users } from '~/server/db/schema';
import {
  createEvent,
  createLembaga,
  createTestDb,
  createUser,
  resetDb,
} from '~/test/test-db';

import { insertMahasiswa } from './mahasiswa-record';

// eslint-disable-next-line vitest/hoisted-apis-on-top
await vi.mock('~/env', () => ({
  env: { SUPERADMIN_EMAILS: [], APP_ENV: 'development' },
}));

const { db, close } = createTestDb();
/** Koneksi kedua, supaya dua transaksi benar-benar berjalan bersamaan. */
const otherConnection = createTestDb();

beforeEach(async () => {
  await resetDb(db);
});
afterAll(async () => {
  await close();
  await otherConnection.close();
});

const NIM = 13519001;

const ctxFor = (user: Record<string, string>, database = db) => {
  const session = { user, expires: '' };
  // eslint-disable-next-line typescript/no-unsafe-type-assertion
  return { db: database, session, headers: new Headers() } as never;
};

async function setup() {
  const owner = await createUser(db, { role: 'lembaga' });
  const lembaga = await createLembaga(db, owner.id);
  const event = await createEvent(db, lembaga.id);
  const admin = await createUser(db, { role: 'admin' });
  const actor = { id: owner.id, role: 'lembaga', lembagaId: lembaga.id };
  const adminActor = { id: admin.id, role: 'admin' };
  return {
    admin,
    addMember: (nim: number) =>
      createCallerFactory(lembagaRouter)(ctxFor(actor)).addAnggotaManual({
        lembagaId: lembaga.id,
        name: 'Wisudawan',
        nim: String(nim),
        division: 'Acara',
        position: 'Staf',
      }),
    addPanitia: (nim: number) =>
      createCallerFactory(eventRouter)(ctxFor(actor)).addNewPanitiaManual({
        lembagaId: lembaga.id,
        event_id: event.id,
        name: 'Wisudawan',
        nim: String(nim),
        division: 'Acara',
        position: 'Staf',
      }),
    createAccount: (nim: number) =>
      createCallerFactory(adminConsoleRouter)(ctxFor(adminActor)).userCreate({
        kind: 'mahasiswa',
        email: `${nim}@mahasiswa.itb.ac.id`,
        name: 'Wisudawan',
        nim: String(nim),
        jurusan: 'Teknik Informatika',
        angkatan: 2019,
      }),
    upload: (nims: number[], database = db) =>
      createCallerFactory(adminRouter)(
        ctxFor(adminActor, database),
      ).uploadAlumniCsv({ nims }),
  };
}

const statusOf = async (nim: number) =>
  (
    await db
      .select({ status: mahasiswa.status })
      .from(mahasiswa)
      .where(eq(mahasiswa.nim, nim))
  ).map((row) => row.status);

const pendingNims = async () =>
  (await db.select({ nim: alumniPending.nim }).from(alumniPending)).map(
    (row) => row.nim,
  );

describe('NIM yang menunggu di alumni_pending', () => {
  it('menjadi alumni lewat anggota manual', async () => {
    const s = await setup();
    await s.upload([NIM]);
    await s.addMember(NIM);
    expect(await statusOf(NIM)).toEqual(['alumni']);
    expect(await pendingNims()).toEqual([]);
  });

  it('menjadi alumni lewat panitia manual', async () => {
    const s = await setup();
    await s.upload([NIM]);
    await s.addPanitia(NIM);
    expect(await statusOf(NIM)).toEqual(['alumni']);
    expect(await pendingNims()).toEqual([]);
  });

  it('menjadi alumni lewat pembuatan akun oleh admin', async () => {
    const s = await setup();
    await s.upload([NIM]);
    await s.createAccount(NIM);
    expect(await statusOf(NIM)).toEqual(['alumni']);
    expect(await pendingNims()).toEqual([]);
  });

  it('NIM lain tetap aktif dan tidak menghapus yang menunggu', async () => {
    const s = await setup();
    await s.upload([NIM]);
    await s.addMember(13523001);
    await s.addPanitia(13523002);
    expect(await statusOf(13523001)).toEqual(['aktif']);
    expect(await statusOf(13523002)).toEqual(['aktif']);
    expect(await pendingNims()).toEqual([NIM]);
  });
});

/** Baris yang tertinggal dari sebelum perbaikan: akun aktif, NIM menunggu. */
async function leftover() {
  const s = await setup();
  await s.addMember(NIM);
  await db.insert(alumniPending).values({ nim: NIM, uploadedBy: s.admin.id });
  const [account] = await db
    .select({ userId: mahasiswa.userId })
    .from(mahasiswa)
    .where(eq(mahasiswa.nim, NIM));
  return { s, userId: account!.userId };
}

describe('data lama', () => {
  it('impor ulang memperbarui akun dan menghapus baris yang menunggu', async () => {
    const { s } = await leftover();
    const result = await s.upload([NIM, NIM, 13519002]);
    expect(result).toMatchObject({ updatedCount: 1, pendingCount: 1 });
    expect(await statusOf(NIM)).toEqual(['alumni']);
    expect(await pendingNims()).toEqual([13519002]);
  });

  it('login pertama menerapkan status pada akun sementara', async () => {
    const { userId } = await leftover();
    await insertMahasiswa(userId, NIM, 'TPB', 2019, db);
    expect(await statusOf(NIM)).toEqual(['alumni']);
    expect(await pendingNims()).toEqual([]);
  });
});

describe('permintaan serentak', () => {
  it('login serentak akun yang sama tidak gagal', async () => {
    const user = await createUser(db);
    await Promise.all(
      [db, otherConnection.db].map((connection) =>
        insertMahasiswa(user.id, NIM, 'TPB', 2019, connection),
      ),
    );
    expect(await statusOf(NIM)).toEqual(['aktif']);
  });

  it('pendaftaran di tengah impor tidak meninggalkan baris menunggu', async () => {
    const s = await setup();
    const nims = Array.from({ length: 10 }, (_, i) => 13518001 + i);
    const accounts = await Promise.all(nims.map(() => createUser(db)));
    for (const [i, nim] of nims.entries()) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.all([
        s.upload([nim], otherConnection.db),
        insertMahasiswa(accounts[i]!.id, nim, 'TPB', 2018, db),
      ]);
    }
    const statuses = await db.select().from(mahasiswa);
    expect(new Set(statuses.map((row) => row.status))).toEqual(
      new Set(['alumni']),
    );
    expect(await pendingNims()).toEqual([]);
    expect(await db.$count(users)).toBeGreaterThan(nims.length);
  });
});
