/** Saran kandidat untuk kursi kosong pada penempatan manual (#588). */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '~/server/db/schema';
import {
  type OprecFixture,
  applyToOprec,
  callerFor,
  codeOf,
  createOprecFixture,
} from '~/test/oprec-fixture';
import { createTestDb, resetDb } from '~/test/test-db';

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

type Settings = NonNullable<
  Parameters<typeof createOprecFixture>[1]
>['settings'];

/** Oprec Acara dan Media dengan skor per divisi, nilai minimum 60. */
async function setup(opts: { quota?: number; settings?: Settings } = {}) {
  const fx = await createOprecFixture(db, {
    divisions: [
      { name: 'Acara', quota: opts.quota ?? 1 },
      { name: 'Media', quota: opts.quota ?? 1 },
    ],
    settings: {
      scoringMode: 'skor',
      statusMethod: 'peringkat_kuota_minimum',
      statusMinScore: 60,
      scoreSource: 'divisi',
      hasGugur: true,
      closerecEnabled: true,
      allowEarlyAssessment: true,
      ...opts.settings,
    },
    criteria: [
      { scope: 'Acara', name: 'Wawancara', kind: 'skor', weight: 100 },
      { scope: 'Media', name: 'Wawancara', kind: 'skor', weight: 100 },
    ],
  });
  const { oprec } = callerFor(db, fx.owner);
  const criteria = await db
    .select()
    .from(schema.criterion)
    .where(eq(schema.criterion.recruitmentId, fx.recruitmentId));
  const criterionOf = (name: string) =>
    criteria.find((row) => row.divisionId === fx.divisions[name]!.id)!.id;

  /** Pendaftar beserta nilai 1 sampai 5 (0 sampai 100) di tiap pilihannya. */
  const apply = async (ratings: Record<string, number | null>) => {
    const names = Object.keys(ratings);
    const applicant = await applyToOprec(db, fx, names);
    const rows = await db
      .select()
      .from(schema.applicationChoice)
      .where(
        eq(schema.applicationChoice.applicationId, applicant.applicationId),
      );
    const choice = (name: string) =>
      rows.find((row) => row.divisionId === fx.divisions[name]!.id)!.id;
    for (const [name, rating] of Object.entries(ratings)) {
      if (rating === null) continue;
      // Tiap nilai menghitung ulang peringkat divisinya, jadi berurutan.
      // eslint-disable-next-line no-await-in-loop
      await oprec.assessSave({
        recruitmentId: fx.recruitmentId,
        applicationId: applicant.applicationId,
        criterionId: criterionOf(name),
        choiceId: choice(name),
        rating,
      });
    }
    return { ...applicant, choice };
  };
  const { recruitmentId } = fx;
  return {
    fx,
    oprec,
    apply,
    media: fx.divisions.Media!,
    acara: fx.divisions.Acara!,
    autofill: () => oprec.autofillCommit({ recruitmentId }),
    seats: (name = 'Media') =>
      oprec.vacantSeats({ recruitmentId, divisionId: fx.divisions[name]!.id }),
    fill: (choiceId: string) => oprec.seatFill({ recruitmentId, choiceId }),
    decide: (choiceId: string, decision: 'terima' | 'tolak') =>
      oprec.decide({ recruitmentId, choiceId, decision }),
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function setPlacement(
  fx: OprecFixture,
  placementState: 'berjalan' | 'masa_banding' | 'final',
) {
  // eslint-disable-next-line drizzle/enforce-update-with-where
  await db
    .update(schema.recruitment)
    .set({ placementState })
    .where(eq(schema.recruitment.id, fx.recruitmentId));
}

async function decisionOf(choiceId: string) {
  const [row] = await db
    .select({
      decision: schema.placementDecision.decision,
      tag: schema.placementDecision.tag,
    })
    .from(schema.placementDecision)
    .where(eq(schema.placementDecision.choiceId, choiceId));
  return row ?? null;
}

async function reasonOf(choiceId: string) {
  const [row] = await db
    .select({ reason: schema.applicationChoice.statusReason })
    .from(schema.applicationChoice)
    .where(eq(schema.applicationChoice.id, choiceId));
  return row!.reason;
}

/**
 * Kuota 1 per divisi. Budi teratas di Acara dan Media, Ani kedua di keduanya,
 * Citra di bawah nilai minimum, Dedi bernilai tinggi tetapi gugur.
 */
async function story() {
  const s = await setup();
  const { recruitmentId } = s.fx;
  const { id: gateId } = await s.oprec.criterionSave({
    recruitmentId,
    scope: s.media.id,
    name: 'Bersedia menginap',
    kind: 'gugur_manual',
    fieldIds: [],
  });
  const budi = await s.apply({ Acara: 5, Media: 5 });
  const ani = await s.apply({ Acara: 4, Media: 4 });
  const citra = await s.apply({ Media: 3 });
  const dedi = await s.apply({ Media: 5 });
  for (const [applicant, gateState] of [
    [budi, 'memenuhi'],
    [ani, 'memenuhi'],
    [citra, 'memenuhi'],
    [dedi, 'tidak'],
  ] as const) {
    // eslint-disable-next-line no-await-in-loop
    await s.oprec.assessSave({
      recruitmentId,
      applicationId: applicant.applicationId,
      criterionId: gateId,
      choiceId: applicant.choice('Media'),
      gateState,
    });
  }
  return { s, budi, ani, citra, dedi };
}

describe('skenario Ani, Budi, Citra, dan Dedi', () => {
  it('dari penilaian sampai Media terisi Ani', async () => {
    const { s, budi, ani, citra, dedi } = await story();
    expect([
      await reasonOf(budi.choice('Media')),
      await reasonOf(ani.choice('Media')),
      await reasonOf(citra.choice('Media')),
      await reasonOf(dedi.choice('Media')),
    ]).toEqual([null, 'di_luar_kuota', 'nilai_minimum', 'gugur']);

    const preview = await s.oprec.autofillPreview({
      recruitmentId: s.fx.recruitmentId,
    });
    expect(
      Object.fromEntries(preview.divisions.map((d) => [d.label, d.empty])),
    ).toEqual({ Acara: 0, Media: 1 });

    await s.autofill();
    expect(await decisionOf(ani.choice('Media'))).toEqual({
      decision: 'tolak',
      tag: 'melebihi_kuota',
    });
    expect(await decisionOf(citra.choice('Media'))).toEqual({
      decision: 'tolak',
      tag: null,
    });

    const seats = await s.seats();
    expect(seats).toMatchObject({ remaining: 1, undecided: 0, notReady: 0 });
    expect(seats!.candidates).toMatchObject([
      {
        choiceId: ani.choice('Media'),
        score: 75,
        rank: 2,
        position: 1,
        tied: false,
        higherReserves: ['Acara'],
      },
    ]);

    await s.fill(ani.choice('Media'));
    expect(await decisionOf(ani.choice('Media'))).toEqual({
      decision: 'terima',
      tag: 'pengisian_kursi',
    });
    expect(await s.seats()).toBeNull();
    const placed = await db
      .select()
      .from(schema.placement)
      .where(
        and(
          eq(schema.placement.userId, ani.userId),
          eq(schema.placement.positionId, s.media.positionId),
        ),
      );
    expect(placed).toHaveLength(1);
    const history = await s.oprec.placementHistory({
      recruitmentId: s.fx.recruitmentId,
      applicationId: ani.applicationId,
    });
    expect(history.map((row) => row.action)).toContain('kursi_diisi');

    // Status penilaian tetap, dan pengisian otomatis tidak menimpanya.
    expect(await reasonOf(ani.choice('Media'))).toBe('di_luar_kuota');
    await s.autofill();
    expect((await decisionOf(ani.choice('Media')))?.decision).toBe('terima');
  });

  it('tabel penempatan menyebut Ani cadangan, bukan Citra dan Dedi', async () => {
    const { s, ani, citra, dedi } = await story();
    await s.autofill();
    const { rows } = await s.oprec.placementRows({
      recruitmentId: s.fx.recruitmentId,
      divisionId: s.media.id,
    });
    const reserveOf = (applicationId: string) =>
      rows
        .find((row) => row.id === applicationId)!
        .choices.find((choice) => choice.divisionId === s.media.id)!.reserve;
    expect(reserveOf(ani.applicationId)).toEqual({ position: 1, tied: false });
    expect(reserveOf(citra.applicationId)).toBeNull();
    expect(reserveOf(dedi.applicationId)).toBeNull();

    const results = await s.oprec.resultsList({
      recruitmentId: s.fx.recruitmentId,
      divisionId: s.media.id,
    });
    const reasonIn = (applicationId: string) =>
      results.rows
        .find((row) => row.id === applicationId)!
        .choices.find((choice) => choice.divisionId === s.media.id)!.reason;
    expect(reasonIn(ani.applicationId)).toContain('Cadangan');
    expect(reasonIn(citra.applicationId)).toBe('Tidak lolos seleksi');
  });

  it('server menolak yang gugur dan yang di bawah nilai minimum', async () => {
    const { s, citra, dedi } = await story();
    await s.autofill();
    expect([
      await codeOf(s.fill(citra.choice('Media'))),
      await codeOf(s.fill(dedi.choice('Media'))),
    ]).toEqual(['CONFLICT', 'CONFLICT']);
  });
});

/** Budi mengisi Acara; `ratings` adalah nilai Media para pendaftar lain. */
async function mediaVacant(s: Setup, ratings: number[]) {
  const budi = await s.apply({ Acara: 5, Media: 5 });
  const others: Awaited<ReturnType<Setup['apply']>>[] = [];
  for (const rating of ratings) {
    // eslint-disable-next-line no-await-in-loop
    others.push(await s.apply({ Media: rating }));
  }
  await s.decide(budi.choice('Acara'), 'terima');
  return { budi, others };
}

describe('kandidat dan urutannya', () => {
  it('kandidat bernilai sama ditandai seri', async () => {
    const s = await setup();
    const { others } = await mediaVacant(s, [4, 4, 4]);
    const seats = await s.seats();
    expect(seats!.candidates.map((row) => row.position)).toEqual([1, 2, 3]);
    expect(seats!.candidates.every((row) => row.tied)).toBe(true);
    expect(new Set(seats!.candidates.map((row) => row.choiceId))).toEqual(
      new Set(others.map((row) => row.choice('Media'))),
    );
  });

  it('saran bergeser ke kandidat berikutnya setelah satu diterima', async () => {
    const s = await setup({ quota: 2 });
    const { others } = await mediaVacant(s, [5, 4, 4]);
    await s.decide(others[0]!.choice('Media'), 'terima');
    const before = await s.seats();
    expect(before!.remaining).toBe(1);
    await s.fill(before!.candidates[0]!.choiceId);
    expect(await s.seats()).toBeNull();
    expect(await codeOf(s.fill(before!.candidates[1]!.choiceId))).toBe(
      'CONFLICT',
    );
  });

  it('yang ditolak orang tidak disarankan', async () => {
    const s = await setup({ settings: { statusMethod: 'ambang' } });
    const { others } = await mediaVacant(s, [4]);
    expect((await s.seats())!.undecided).toBe(1);
    await s.decide(others[0]!.choice('Media'), 'tolak');
    expect((await s.seats())!.candidates).toEqual([]);
    expect(await codeOf(s.fill(others[0]!.choice('Media')))).toBe('CONFLICT');
  });

  it('metode ambang: yang ditolak otomatis karena kuota menjadi cadangan', async () => {
    const s = await setup({ settings: { statusMethod: 'ambang' } });
    const first = await s.apply({ Media: 5 });
    const second = await s.apply({ Media: 4 });
    await s.autofill();
    expect(await decisionOf(second.choice('Media'))).toEqual({
      decision: 'tolak',
      tag: 'melebihi_kuota',
    });
    expect(await s.seats()).toBeNull();

    // Kursi kosong belakangan karena yang pertama pindah ke Acara.
    await s.oprec.directMove({
      recruitmentId: s.fx.recruitmentId,
      applicationId: first.applicationId,
      toDivisionId: s.acara.id,
      reason: 'Kebutuhan Acara.',
    });
    expect((await s.seats())!.candidates.map((row) => row.choiceId)).toEqual([
      second.choice('Media'),
    ]);
  });

  it('status yang diubah manual menjadi tidak lolos bukan kandidat', async () => {
    const s = await setup();
    const { others } = await mediaVacant(s, [4]);
    expect((await s.seats())!.candidates).toHaveLength(1);
    await s.oprec.overrideSet({
      recruitmentId: s.fx.recruitmentId,
      choiceId: others[0]!.choice('Media'),
      status: 'tidak_lolos',
      reason: 'Mengundurkan diri.',
      isSensitive: false,
    });
    expect((await s.seats())!.candidates).toEqual([]);
  });

  it('yang diterima lewat closerec di divisi lain bukan kandidat', async () => {
    const s = await setup();
    const { others } = await mediaVacant(s, [4]);
    const [user] = await db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, others[0]!.userId));
    await s.oprec.closerecAdd({
      recruitmentId: s.fx.recruitmentId,
      identifier: user!.email,
      divisionId: s.acara.id,
    });
    expect((await s.seats())!.candidates).toEqual([]);
    expect(await codeOf(s.fill(others[0]!.choice('Media')))).toBe('CONFLICT');
  });

  it('yang belum selesai dinilai hanya dihitung', async () => {
    const s = await setup();
    await mediaVacant(s, [4]);
    await s.apply({ Media: null });
    expect(await s.seats()).toMatchObject({
      notReady: 1,
      candidates: [{ position: 1 }],
    });
  });

  it('bertahap menunggu pilihan sebelumnya; sekaligus tidak', async () => {
    const outcomes: number[] = [];
    for (const stagedPlacement of [true, false]) {
      // eslint-disable-next-line no-await-in-loop
      const s = await setup({ settings: { stagedPlacement } });
      // eslint-disable-next-line no-await-in-loop
      await mediaVacant(s, []);
      // Pilihan pertamanya (Acara) belum dinilai.
      // eslint-disable-next-line no-await-in-loop
      await s.apply({ Acara: null, Media: 4 });
      // eslint-disable-next-line no-await-in-loop
      outcomes.push((await s.seats())!.candidates.length);
    }
    expect(outcomes).toEqual([0, 1]);
  });
});

describe('mempertimbangkan lagi yang pernah ditolak', () => {
  it('penolakan otomatis lama tanpa penanda dapat dikembalikan menjadi kandidat', async () => {
    const { s, ani, citra, dedi } = await story();
    await s.autofill();
    // Keadaan sebelum penanda `melebihi_kuota` ada.
    // eslint-disable-next-line drizzle/enforce-update-with-where
    await db
      .update(schema.placementDecision)
      .set({ tag: null })
      .where(eq(schema.placementDecision.decision, 'tolak'));
    const before = await s.seats();
    expect(before!.candidates).toEqual([]);
    expect(before!.rejected).toMatchObject([
      { choiceId: ani.choice('Media'), score: 75, rank: 2 },
    ]);

    const { recruitmentId } = s.fx;
    const reconsider = (choiceId: string) =>
      s.oprec.seatReconsider({ recruitmentId, choiceId });
    expect([
      await codeOf(reconsider(citra.choice('Media'))),
      await codeOf(reconsider(dedi.choice('Media'))),
    ]).toEqual(['CONFLICT', 'CONFLICT']);

    await reconsider(ani.choice('Media'));
    expect(await decisionOf(ani.choice('Media'))).toEqual({
      decision: 'tolak',
      tag: 'melebihi_kuota',
    });
    const after = await s.seats();
    expect(after!.rejected).toEqual([]);
    expect(after!.candidates).toHaveLength(1);
    expect(await codeOf(s.fill(ani.choice('Media')))).toBe('OK');
  });

  it('hanya pengambil keputusan divisi itu, dan tertutup setelah final', async () => {
    const s = await setup();
    const { others } = await mediaVacant(s, [4]);
    const choiceId = others[0]!.choice('Media');
    await db.insert(schema.placementDecision).values({
      choiceId,
      decision: 'tolak',
      decidedBy: s.fx.owner.id,
    });
    const input = { recruitmentId: s.fx.recruitmentId, choiceId };
    const acaraHead = callerFor(db, s.acara.kadiv).oprec;
    expect(await codeOf(acaraHead.seatReconsider(input))).toBe('FORBIDDEN');
    await setPlacement(s.fx, 'final');
    expect(await codeOf(s.oprec.seatReconsider(input))).toBe('FORBIDDEN');
    await setPlacement(s.fx, 'masa_banding');
    expect(await codeOf(s.oprec.seatReconsider(input))).toBe('OK');
  });
});

describe('saringan Status pilihan', () => {
  it('memisahkan Cadangan dari Tidak lolos', async () => {
    const { s, budi, ani, citra, dedi } = await story();
    const find = async (status: 'cadangan' | 'tidak_lolos' | 'lolos') => {
      const { rows } = await s.oprec.applicants({
        recruitmentId: s.fx.recruitmentId,
        status,
      });
      return new Set(rows.map((row) => row.id));
    };
    expect(await find('cadangan')).toEqual(new Set([ani.applicationId]));
    expect(await find('tidak_lolos')).toEqual(
      new Set([citra.applicationId, dedi.applicationId]),
    );
    expect(await find('lolos')).toEqual(new Set([budi.applicationId]));

    // Status yang diubah manual mengalahkan alasan hitungan.
    await s.oprec.overrideSet({
      recruitmentId: s.fx.recruitmentId,
      choiceId: ani.choice('Media'),
      status: 'tidak_lolos',
      reason: 'Mengundurkan diri.',
    });
    expect(await find('tidak_lolos')).toContain(ani.applicationId);
  });
});

describe('kapan panel berlaku', () => {
  it('tetap dapat dipakai saat masa banding, tertutup setelah final', async () => {
    const s = await setup();
    const { others } = await mediaVacant(s, [4, 4]);
    await setPlacement(s.fx, 'final');
    expect(await s.seats()).toBeNull();
    expect(await codeOf(s.fill(others[0]!.choice('Media')))).toBe('FORBIDDEN');
    await setPlacement(s.fx, 'masa_banding');
    expect((await s.seats())!.candidates).toHaveLength(2);
    expect(await codeOf(s.fill(others[0]!.choice('Media')))).toBe('OK');
  });

  it('tidak tampil bila kuota 0', async () => {
    const s = await setup({ quota: 0 });
    const { others } = await mediaVacant(s, [4]);
    expect(await s.seats()).toBeNull();
    expect(await codeOf(s.fill(others[0]!.choice('Media')))).toBe('CONFLICT');
  });

  it('keputusan langsung hanya menampilkan jumlah kursi', async () => {
    const s = await setup({ settings: { scoringMode: 'keputusan_langsung' } });
    await applyToOprec(db, s.fx, ['Media']);
    expect(await s.seats()).toMatchObject({
      remaining: 1,
      suggests: false,
      candidates: [],
    });
  });

  it('hanya pengambil keputusan divisi itu', async () => {
    const s = await setup();
    const { others } = await mediaVacant(s, [4]);
    const acaraHead = callerFor(db, s.acara.kadiv).oprec;
    const mediaHead = callerFor(db, s.media.kadiv).oprec;
    const input = {
      recruitmentId: s.fx.recruitmentId,
      choiceId: others[0]!.choice('Media'),
    };
    const view = {
      recruitmentId: s.fx.recruitmentId,
      divisionId: s.media.id,
    };
    expect([
      await codeOf(acaraHead.vacantSeats(view)),
      await codeOf(acaraHead.seatFill(input)),
      await codeOf(mediaHead.vacantSeats(view)),
      await codeOf(mediaHead.seatFill(input)),
    ]).toEqual(['FORBIDDEN', 'FORBIDDEN', 'OK', 'OK']);
  });
});

describe('permintaan serentak', () => {
  it('dua divisi menerima orang yang sama: hanya satu penerimaan', async () => {
    const s = await setup({
      settings: { statusMethod: 'ambang', stagedPlacement: false },
    });
    const top = await s.apply({ Acara: 5 });
    const topMedia = await s.apply({ Media: 5 });
    const ani = await s.apply({ Acara: 4, Media: 4 });
    await s.autofill();
    // Kedua divisi kehilangan orang teratasnya.
    await s.decide(top.choice('Acara'), 'tolak');
    await s.decide(topMedia.choice('Media'), 'tolak');

    const codes = await Promise.all([
      codeOf(
        callerFor(db, s.fx.owner).oprec.seatFill({
          recruitmentId: s.fx.recruitmentId,
          choiceId: ani.choice('Acara'),
        }),
      ),
      codeOf(
        callerFor(otherConnection.db, s.fx.owner).oprec.seatFill({
          recruitmentId: s.fx.recruitmentId,
          choiceId: ani.choice('Media'),
        }),
      ),
    ]);
    expect(new Set(codes)).toEqual(new Set(['OK', 'CONFLICT']));
    const placed = await db
      .select()
      .from(schema.placement)
      .where(eq(schema.placement.userId, ani.userId));
    expect(placed).toHaveLength(1);
  });

  it('satu kursi tidak terisi dua orang', async () => {
    const s = await setup();
    const { others } = await mediaVacant(s, [4, 4]);
    const codes = await Promise.all(
      [db, otherConnection.db].map((connection, i) =>
        codeOf(
          callerFor(connection, s.fx.owner).oprec.seatFill({
            recruitmentId: s.fx.recruitmentId,
            choiceId: others[i]!.choice('Media'),
          }),
        ),
      ),
    );
    expect(new Set(codes)).toEqual(new Set(['OK', 'CONFLICT']));
  });
});
