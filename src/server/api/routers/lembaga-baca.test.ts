/**
 * Jaring pengaman untuk procedure `lembaga.*` yang belum diuji berkas lain:
 * bacaan publik dan `addAnggotaManual`.
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createCallerFactory } from '~/server/api/trpc';
import * as schema from '~/server/db/schema';
import { type Actor, codeOf } from '~/test/oprec-fixture';
import {
  addMembership,
  createEvent,
  createLembaga,
  createMahasiswa,
  createTestDb,
  createUser,
  resetDb,
} from '~/test/test-db';

import { lembagaRouter } from './lembaga';

const { db, close } = createTestDb();

beforeEach(async () => {
  await resetDb(db);
});
afterAll(async () => {
  await close();
});

function callerOf(actor: Actor | null) {
  const session = actor
    ? { user: { name: null, email: null, image: '', ...actor }, expires: '' }
    : null;
  return createCallerFactory(lembagaRouter)({
    db,
    session,
    headers: new Headers(),
  });
}

async function student(name: string, nim: number, jurusan = 'Fisika') {
  const user = await createUser(db, { name });
  await createMahasiswa(db, user.id, { nim, jurusan });
  return user;
}

async function setup() {
  const owner = await createUser(db, {
    role: 'lembaga',
    image: 'https://contoh.test/foto.png',
  });
  const lembaga = await createLembaga(db, owner.id, {
    name: 'Himpunan Uji',
    description: 'Deskripsi.',
    type: 'Himpunan',
    major: 'Fisika',
  });
  const budi = await student('Budi', 10_223_001);
  const citra = await student('Citra', 10_223_002, 'Kimia');
  return {
    lembagaId: lembaga.id,
    budi,
    citra,
    owner: callerOf({ id: owner.id, role: 'lembaga', lembagaId: lembaga.id }),
    visitor: callerOf({ id: budi.id, role: 'mahasiswa' }),
    guest: callerOf(null),
  };
}

const LAMA = {
  startDate: new Date('2026-01-01T00:00:00Z'),
  endDate: new Date('2026-02-01T00:00:00Z'),
};
const BARU = {
  startDate: new Date('2026-03-01T00:00:00Z'),
  endDate: new Date('2026-04-01T00:00:00Z'),
};
const iso = (period: typeof LAMA) => ({
  start_date: period.startDate.toISOString(),
  end_date: period.endDate.toISOString(),
});

/** Budi terpilih di dua periode, Citra hanya di periode baru. */
async function bestStaffWorld() {
  const s = await setup();
  const event = await createEvent(db, s.lembagaId, { name: 'Kegiatan Uji' });
  const picks = [
    { mahasiswaId: s.budi.id, division: 'Acara', ...LAMA },
    { mahasiswaId: s.budi.id, division: 'Humas', ...BARU },
    { mahasiswaId: s.citra.id, division: 'Acara', ...BARU },
  ];
  await db
    .insert(schema.bestStaffLembaga)
    .values(
      picks.map((pick) => Object.assign({ lembagaId: s.lembagaId }, pick)),
    );
  await db
    .insert(schema.bestStaffKegiatan)
    .values(picks.map((pick) => Object.assign({ eventId: event.id }, pick)));
  const staff = (name: string, division: string) => {
    const isBudi = name === 'Budi';
    return {
      user_id: isBudi ? s.budi.id : s.citra.id,
      name,
      image: null,
      nim: isBudi ? '10223001' : '10223002',
      jurusan: isBudi ? 'Fisika' : 'Kimia',
      division,
    };
  };
  return {
    ...s,
    eventId: event.id,
    baru: [staff('Budi', 'Humas'), staff('Citra', 'Acara')],
    lama: [staff('Budi', 'Acara')],
  };
}

describe('getInfo', () => {
  it('memuat detail lembaga', async () => {
    const s = await setup();
    await addMembership(db, s.lembagaId, s.budi.id);
    expect(await s.visitor.getInfo({ lembagaId: s.lembagaId })).toMatchObject({
      id: s.lembagaId,
      nama: 'Himpunan Uji',
      foto: 'https://contoh.test/foto.png',
      deskripsi: 'Deskripsi.',
      tipe_lembaga: 'Himpunan',
      detail_tambahan: { jurusan: 'Fisika', bidang: null, jumlah_anggota: 1 },
    });
  });

  it('menolak lembaga yang tidak ada', async () => {
    const s = await setup();
    expect(await codeOf(s.visitor.getInfo({ lembagaId: 'tidak-ada' }))).toBe(
      'NOT_FOUND',
    );
  });
});

describe('getAllAnggota', () => {
  it('memuat anggota aktif dan menyaring menurut nama atau NIM', async () => {
    const s = await setup();
    await addMembership(db, s.lembagaId, s.budi.id);
    await addMembership(db, s.lembagaId, s.citra.id);
    const former = await student('Dedi', 10_223_003);
    await addMembership(db, s.lembagaId, former.id, 'keluar');
    const names = async (filter: { namaOrNim?: string; divisi?: string }) => {
      const rows = await s.visitor.getAllAnggota({
        lembagaId: s.lembagaId,
        ...filter,
      });
      return rows.map((row) => row.nama);
    };

    expect(await names({})).toEqual(['Budi', 'Citra']);
    expect(await names({ namaOrNim: 'cit' })).toEqual(['Citra']);
    expect(await names({ namaOrNim: '10223001' })).toEqual(['Budi']);
    expect(await names({ divisi: 'Tidak Ada' })).toEqual([]);
  });
});

describe('getHighlightedEvent dan getEvents', () => {
  it('memuat kegiatan yang disorot, atau null', async () => {
    const s = await setup();
    const input = { lembagaId: s.lembagaId };
    await createEvent(db, s.lembagaId);
    expect(await s.visitor.getHighlightedEvent(input)).toBeNull();

    const event = await createEvent(db, s.lembagaId, {
      name: 'Sorotan',
      description: 'Isi.',
      is_highlighted: true,
    });
    expect(await s.visitor.getHighlightedEvent(input)).toEqual({
      id: event.id,
      nama: 'Sorotan',
      deskripsi: 'Isi.',
      poster: null,
    });
  });

  it('membagi kegiatan per sepuluh, terbaru dahulu', async () => {
    const s = await setup();
    await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        createEvent(db, s.lembagaId, {
          name: `K${index + 1}`,
          start_date: new Date(Date.UTC(2026, index, 1)),
        }),
      ),
    );
    const [first, second] = await Promise.all(
      [1, 2].map((page) =>
        s.visitor.getEvents({ lembagaId: s.lembagaId, page }),
      ),
    );
    expect(first!.totalPages).toBe(2);
    expect(first!.events).toHaveLength(10);
    expect(first!.events[0]!.nama).toBe('K12');
    expect(second!.events.map((event) => event.nama)).toEqual(['K2', 'K1']);
  });
});

describe('best staff', () => {
  it('memuat periode terbaru lembaga dan kegiatan', async () => {
    const s = await bestStaffWorld();
    const results = await Promise.all([
      s.visitor.getLatestBestStaffLembaga({ lembaga_id: s.lembagaId }),
      s.visitor.getLatestBestStaffKegiatan({ event_id: s.eventId }),
    ]);
    for (const latest of results) {
      expect(latest).toMatchObject(iso(BARU));
      expect(latest.best_staff_list).toHaveLength(2);
      expect(latest.best_staff_list).toEqual(expect.arrayContaining(s.baru));
    }
  });

  it('menolak bila belum ada periode', async () => {
    const s = await setup();
    expect(
      await codeOf(
        s.visitor.getLatestBestStaffLembaga({ lembaga_id: s.lembagaId }),
      ),
    ).toBe('NOT_FOUND');
    expect(
      await codeOf(
        s.visitor.getLatestBestStaffKegiatan({ event_id: 'tidak-ada' }),
      ),
    ).toBe('NOT_FOUND');
  });

  it('mengelompokkan histori per periode, terbaru dahulu', async () => {
    const s = await bestStaffWorld();
    const results = await Promise.all([
      s.visitor.getAllHistoryBestStaffLembaga({ lembaga_id: s.lembagaId }),
      s.visitor.getAllHistoryBestStaffKegiatan({ event_id: s.eventId }),
    ]);
    for (const { periode } of results) {
      expect(periode).toMatchObject([iso(BARU), iso(LAMA)]);
      expect(periode[0]!.best_staff_list).toHaveLength(2);
      expect(periode[0]!.best_staff_list).toEqual(
        expect.arrayContaining(s.baru),
      );
      expect(periode[1]!.best_staff_list).toEqual(s.lama);
    }
  });

  it('memuat histori seorang mahasiswa', async () => {
    const s = await bestStaffWorld();
    const history = await s.visitor.getAllHistoryBestStaffMahasiswa({
      mahasiswa_id: s.budi.id,
    });
    const kegiatan = { event_id: s.eventId, name: 'Kegiatan Uji' };
    const lembaga = { lembaga_id: s.lembagaId, lembaga_name: 'Himpunan Uji' };
    expect(history).toEqual({
      best_staff_kegiatan: [
        { ...kegiatan, ...iso(BARU), division: 'Humas' },
        { ...kegiatan, ...iso(LAMA), division: 'Acara' },
      ],
      best_staff_lembaga: [
        { ...lembaga, ...iso(BARU), division: 'Humas' },
        { ...lembaga, ...iso(LAMA), division: 'Acara' },
      ],
    });
  });
});

const manualInput = (lembagaId: string, over = {}) => ({
  lembagaId,
  name: 'Eka',
  nim: '10223050',
  division: 'Acara',
  position: 'Staf',
  ...over,
});

describe('addAnggotaManual', () => {
  it('membuat akun placeholder dan keanggotaannya', async () => {
    const s = await setup();
    expect(await s.owner.addAnggotaManual(manualInput(s.lembagaId))).toEqual({
      success: true,
    });
    const [row] = await db
      .select({
        name: schema.users.name,
        role: schema.users.role,
        verified: schema.users.emailVerified,
        nim: schema.mahasiswa.nim,
        jurusan: schema.mahasiswa.jurusan,
        angkatan: schema.mahasiswa.angkatan,
        status: schema.lembagaMembership.status,
      })
      .from(schema.users)
      .innerJoin(schema.mahasiswa, eq(schema.mahasiswa.userId, schema.users.id))
      .innerJoin(
        schema.lembagaMembership,
        eq(schema.lembagaMembership.userId, schema.users.id),
      )
      .where(eq(schema.users.email, '10223050@mahasiswa.itb.ac.id'));
    expect(row).toEqual({
      name: 'Eka',
      role: 'mahasiswa',
      verified: null,
      nim: 10_223_050,
      jurusan: 'Fisika',
      angkatan: 2023,
      status: 'aktif',
    });
  });

  it('memakai akun yang ada, dan menolak nama berbeda atau anggota ganda', async () => {
    const s = await setup();
    const user = await createUser(db, {
      name: 'Eka',
      email: '10223050@mahasiswa.itb.ac.id',
    });
    await createMahasiswa(db, user.id, { nim: 10_223_050 });

    expect(
      await codeOf(
        s.owner.addAnggotaManual(manualInput(s.lembagaId, { name: 'Lain' })),
      ),
    ).toBe('BAD_REQUEST');
    await s.owner.addAnggotaManual(manualInput(s.lembagaId));
    expect(
      await codeOf(s.owner.addAnggotaManual(manualInput(s.lembagaId))),
    ).toBe('CONFLICT');
    expect(
      await db
        .select({ userId: schema.lembagaMembership.userId })
        .from(schema.lembagaMembership),
    ).toEqual([{ userId: user.id }]);
  });

  it('hanya untuk pengelola lembaga itu', async () => {
    const s = await setup();
    expect(
      await codeOf(s.visitor.addAnggotaManual(manualInput(s.lembagaId))),
    ).toBe('FORBIDDEN');
    expect(
      await codeOf(s.guest.addAnggotaManual(manualInput(s.lembagaId))),
    ).toBe('UNAUTHORIZED');
  });
});
