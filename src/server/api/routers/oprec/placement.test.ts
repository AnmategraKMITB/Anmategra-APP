/**
 * Jaring pengaman perilaku penempatan di `placement/`: tiap procedure dipanggil
 * lewat router dan diperiksa hasilnya di database.
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '~/server/db/schema';
import {
  type Actor,
  applyToOprec,
  callerFor,
  choicesOf,
  codeOf,
  createOprecFixture,
} from '~/test/oprec-fixture';
import {
  createMahasiswa,
  createTestDb,
  createUser,
  resetDb,
} from '~/test/test-db';

const { db, close } = createTestDb();

beforeEach(async () => {
  await resetDb(db);
});
afterAll(async () => {
  await close();
});

type PlacementState = 'berjalan' | 'masa_banding' | 'final';

/** Oprec Acara dan Humas; tiap divisi berkuota `quota` dan punya Kadiv. */
async function setup(quota = 2) {
  const fx = await createOprecFixture(db, {
    divisions: [
      { name: 'Acara', quota, withHead: true },
      { name: 'Humas', quota, withHead: true },
    ],
    settings: { closerecEnabled: true },
  });
  const acara = fx.divisions.Acara!;
  const humas = fx.divisions.Humas!;
  const recruitmentId = fx.recruitmentId;

  const outsiderUser = await createUser(db);
  const outsider: Actor = { id: outsiderUser.id, role: 'mahasiswa' };

  // Penilai umum punya peran di oprec, tetapi tidak memegang keputusan.
  const assessorUser = await createUser(db);
  await db
    .insert(schema.recruitmentAssessor)
    .values({ recruitmentId, userId: assessorUser.id, divisionId: null });
  const assessor: Actor = { id: assessorUser.id, role: 'mahasiswa' };

  return {
    fx,
    recruitmentId,
    acara,
    humas,
    admin: callerFor(db, fx.owner).oprec,
    kadivAcara: callerFor(db, acara.kadiv).oprec,
    kadivHumas: callerFor(db, humas.kadiv).oprec,
    assessor: callerFor(db, assessor).oprec,
    outsider: callerFor(db, outsider).oprec,
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function setState(s: Setup, placementState: PlacementState) {
  // eslint-disable-next-line drizzle/enforce-update-with-where
  await db
    .update(schema.recruitment)
    .set({ placementState })
    .where(eq(schema.recruitment.id, s.recruitmentId));
}

async function choiceIn(applicationId: string, divisionId: string) {
  const choices = await choicesOf(db, applicationId);
  return choices.find((choice) => choice.divisionId === divisionId)!;
}

/** Pendaftar yang pilihan pertamanya (Acara) sudah diputuskan. */
async function decidedApplicant(
  s: Setup,
  decision: 'terima' | 'tolak',
  choices: string[] = ['Acara'],
) {
  const applicant = await applyToOprec(db, s.fx, choices);
  const choice = await choiceIn(applicant.applicationId, s.acara.id);
  await s.admin.decide({
    recruitmentId: s.recruitmentId,
    choiceId: choice.id,
    decision,
  });
  return { ...applicant, choiceId: choice.id };
}

async function decisionOf(choiceId: string) {
  const [row] = await db
    .select({
      decision: schema.placementDecision.decision,
      tag: schema.placementDecision.tag,
      reason: schema.placementDecision.reason,
      overQuotaConfirmed: schema.placementDecision.overQuotaConfirmed,
    })
    .from(schema.placementDecision)
    .where(eq(schema.placementDecision.choiceId, choiceId));
  return row;
}

/** Jabatan hasil oprec yang ditempati seseorang. */
async function positionsOf(userId: string) {
  const rows = await db
    .select({ positionId: schema.placement.positionId })
    .from(schema.placement)
    .where(eq(schema.placement.userId, userId));
  return rows.map((row) => row.positionId);
}

async function transfersOf(applicationId: string) {
  return db
    .select({
      status: schema.transferRequest.status,
      fromDivisionId: schema.transferRequest.fromDivisionId,
      toDivisionId: schema.transferRequest.toDivisionId,
      reason: schema.transferRequest.reason,
    })
    .from(schema.transferRequest)
    .where(eq(schema.transferRequest.applicationId, applicationId));
}

async function addCloserec(s: Setup) {
  const user = await createUser(db);
  await createMahasiswa(db, user.id);
  const { id: choiceId } = await s.admin.closerecAdd({
    recruitmentId: s.recruitmentId,
    identifier: user.email,
    divisionId: s.acara.id,
    note: 'Panitia tahun lalu.',
  });
  return { userId: user.id, choiceId };
}

const DENIED = new Set(['FORBIDDEN']);

/** Kumpulan kode galat dari pemanggilan yang sama oleh beberapa pemanggil. */
async function codesOf(
  callers: Setup['admin'][],
  call: (caller: Setup['admin']) => Promise<unknown>,
) {
  return new Set(await Promise.all(callers.map((c) => codeOf(call(c)))));
}

/** Kuota 1: dua pendaftar lolos berebut Acara, satu sendirian di Humas. */
async function waitingWorld() {
  const s = await setup(1);
  const a = await applyToOprec(db, s.fx, ['Acara']);
  const b = await applyToOprec(db, s.fx, ['Acara']);
  const c = await applyToOprec(db, s.fx, ['Humas']);
  await Promise.all(
    [a, b, c].map((applicant, index) =>
      // eslint-disable-next-line drizzle/enforce-update-with-where
      db
        .update(schema.applicationChoice)
        .set({ computedStatus: 'lolos', score: String(90 - index) })
        .where(
          eq(schema.applicationChoice.applicationId, applicant.applicationId),
        ),
    ),
  );
  return s;
}

async function rejected(quota = 2) {
  const s = await setup(quota);
  const applicant = await decidedApplicant(s, 'tolak');
  const input = {
    recruitmentId: s.recruitmentId,
    choiceId: applicant.choiceId,
    reason: 'Berkas susulan sah.',
  };
  return { s, applicant, input };
}

const move = (s: Setup, applicationId: string) => ({
  recruitmentId: s.recruitmentId,
  applicationId,
  toDivisionId: s.humas.id,
  reason: 'Kebutuhan Humas.',
});

async function acceptedInAppeal() {
  const s = await setup();
  const applicant = await decidedApplicant(s, 'terima');
  await setState(s, 'masa_banding');
  const input = {
    recruitmentId: s.recruitmentId,
    applicationId: applicant.applicationId,
    toDivisionId: s.humas.id,
    reason: 'Lebih cocok di Humas.',
  };
  return { s, applicant, input };
}

/** Permintaan atas pendaftar oprec lain, tersimpan sebelum ada pemeriksaan. */
async function foreignRequest() {
  const { s } = await acceptedInAppeal();
  const other = await setup();
  const foreign = await decidedApplicant(other, 'terima');
  const [request] = await db
    .insert(schema.transferRequest)
    .values({
      recruitmentId: s.recruitmentId,
      applicationId: foreign.applicationId,
      fromDivisionId: other.acara.id,
      toDivisionId: s.humas.id,
      reason: 'Tersimpan sebelum pemeriksaan ada.',
      requestedBy: s.fx.owner.id,
    })
    .returning({ id: schema.transferRequest.id });
  return {
    s,
    foreign: { ...foreign, positionId: other.acara.positionId },
    requestId: request!.id,
  };
}

const rule = (from: string, to: string, allowed: boolean) => ({
  viewerDivisionId: from,
  targetDivisionId: to,
  allowed,
});

describe('placementRows', () => {
  it('memuat pendaftar divisi beserta tahap dan keputusannya', async () => {
    const s = await setup();
    const accepted = await decidedApplicant(s, 'terima', ['Acara', 'Humas']);
    await applyToOprec(db, s.fx, ['Humas']);

    const acara = await s.kadivAcara.placementRows({
      recruitmentId: s.recruitmentId,
      divisionId: s.acara.id,
    });
    expect(acara.total).toBe(1);
    expect(acara.division).toEqual({
      id: s.acara.id,
      label: 'Acara',
      quota: 2,
    });
    expect(acara.rows[0]).toMatchObject({
      id: accepted.applicationId,
      acceptedElsewhere: false,
    });
    expect(
      acara.rows[0]!.choices.map((c) => [c.label, c.rank, c.decision]),
    ).toEqual([
      ['Acara', 1, 'terima'],
      ['Humas', 2, null],
    ]);
    expect(acara.rows[0]!.choices[1]!.stage).toBe('tertutup');

    const humas = await s.kadivHumas.placementRows({
      recruitmentId: s.recruitmentId,
      divisionId: s.humas.id,
    });
    expect(humas.total).toBe(2);
    expect(
      humas.rows.find((row) => row.id === accepted.applicationId)!
        .acceptedElsewhere,
    ).toBe(true);
  });

  it('menyaring menurut urutan pilihan, NIM, dan halaman', async () => {
    const s = await setup();
    const first = await applyToOprec(db, s.fx, ['Humas']);
    const second = await applyToOprec(db, s.fx, ['Acara', 'Humas']);
    const base = { recruitmentId: s.recruitmentId, divisionId: s.humas.id };

    const rankTwo = await s.admin.placementRows({ ...base, rank: 2 });
    expect(rankTwo.rows.map((row) => row.id)).toEqual([second.applicationId]);

    const [student] = await db
      .select({ nim: schema.mahasiswa.nim })
      .from(schema.mahasiswa)
      .where(eq(schema.mahasiswa.userId, first.userId));
    const byNim = await s.admin.placementRows({
      ...base,
      search: String(student!.nim),
    });
    expect(byNim.rows.map((row) => row.id)).toEqual([first.applicationId]);

    const pages = await Promise.all(
      [1, 2].map((page) =>
        s.admin.placementRows({ ...base, page, pageSize: 1 }),
      ),
    );
    expect(pages.map((page) => page.total)).toEqual([2, 2]);
    expect(
      new Set(pages.flatMap((page) => page.rows.map((r) => r.id))),
    ).toEqual(new Set([first.applicationId, second.applicationId]));
  });

  it('menolak yang tidak memegang keputusan divisi itu', async () => {
    const s = await setup();
    const input = { recruitmentId: s.recruitmentId, divisionId: s.acara.id };
    expect(
      await codesOf([s.kadivHumas, s.assessor, s.outsider], (caller) =>
        caller.placementRows(input),
      ),
    ).toEqual(DENIED);
  });
});

describe('autofillPreview', () => {
  it('menghitung rencana tanpa menulis keputusan', async () => {
    const s = await waitingWorld();

    const preview = await s.admin.autofillPreview({
      recruitmentId: s.recruitmentId,
    });

    const byLabel = new Map(preview.divisions.map((row) => [row.label, row]));
    expect(byLabel.size).toBe(2);
    expect(byLabel.get('Acara')).toMatchObject({
      quota: 1,
      terima: 1,
      over: 1,
    });
    expect(byLabel.get('Humas')).toMatchObject({
      quota: 1,
      terima: 1,
      over: 0,
    });
    expect(preview.totals).toMatchObject({ terima: 2, over: 1 });
    expect(await db.select().from(schema.placementDecision)).toEqual([]);
  });

  it('membatasi Kadiv pada divisinya dan penilai pada daftar kosong', async () => {
    const s = await waitingWorld();
    const input = { recruitmentId: s.recruitmentId };

    const kadiv = await s.kadivHumas.autofillPreview(input);
    expect(kadiv.divisions.map((row) => row.label)).toEqual(['Humas']);
    expect(kadiv.totals).toMatchObject({ terima: 1, over: 0 });

    const assessor = await s.assessor.autofillPreview(input);
    expect(assessor.divisions).toEqual([]);
  });

  it('menolak orang luar dan oprec yang memakai penempatan prioritas', async () => {
    const s = await setup();
    const input = { recruitmentId: s.recruitmentId };
    expect(await codeOf(s.outsider.autofillPreview(input))).toBe('FORBIDDEN');

    await s.admin.prioritySetMethod({ ...input, method: 'prioritas' });
    expect(await codeOf(s.admin.autofillPreview(input))).toBe('FORBIDDEN');
  });
});

describe('placementAccepted', () => {
  it('memuat hanya yang diterima di divisi itu', async () => {
    const s = await setup();
    const accepted = await decidedApplicant(s, 'terima');
    await decidedApplicant(s, 'tolak');

    const result = await s.kadivAcara.placementAccepted({
      recruitmentId: s.recruitmentId,
      divisionId: s.acara.id,
    });

    expect(result.division).toMatchObject({ label: 'Acara', quota: 2 });
    expect(result.rows.map((row) => row.applicationId)).toEqual([
      accepted.applicationId,
    ]);
  });

  it('membuka divisi lain hanya lewat pengaturan visibilitas', async () => {
    const s = await setup();
    const input = { recruitmentId: s.recruitmentId, divisionId: s.acara.id };
    const save = (allowed: boolean) =>
      s.admin.visibilitySave({
        recruitmentId: s.recruitmentId,
        default: !allowed,
        overrides: [
          {
            viewerDivisionId: s.humas.id,
            targetDivisionId: s.acara.id,
            allowed,
          },
        ],
      });

    await save(false);
    expect(await codeOf(s.kadivHumas.placementAccepted(input))).toBe(
      'FORBIDDEN',
    );
    await save(true);
    expect(await codeOf(s.kadivHumas.placementAccepted(input))).toBe('OK');

    expect(
      await codesOf([s.assessor, s.outsider], (caller) =>
        caller.placementAccepted(input),
      ),
    ).toEqual(DENIED);
  });

  it('menolak divisi milik oprec lain', async () => {
    const s = await setup();
    const other = await setup();
    expect(
      await codeOf(
        s.admin.placementAccepted({
          recruitmentId: s.recruitmentId,
          divisionId: other.acara.id,
        }),
      ),
    ).toBe('NOT_FOUND');
  });
});

describe('placementHistory', () => {
  it('memuat jejak terbaru dahulu tanpa alasan yang sensitif', async () => {
    const s = await setup();
    const applicant = await decidedApplicant(s, 'terima');
    await s.admin.directMove({
      recruitmentId: s.recruitmentId,
      applicationId: applicant.applicationId,
      toDivisionId: s.humas.id,
      reason: 'Alasan rahasia.',
    });

    const rows = await s.kadivAcara.placementHistory({
      recruitmentId: s.recruitmentId,
      applicationId: applicant.applicationId,
    });

    expect(rows.map((row) => row.action).slice(0, 2)).toEqual([
      'pindah_langsung',
      'keputusan_penempatan',
    ]);
    expect(rows[0]!.detail).toEqual({
      fromDivisionId: s.acara.id,
      toDivisionId: s.humas.id,
      outsideChoices: true,
    });
    expect(JSON.stringify(rows)).not.toContain('rahasia');
  });

  it('menolak yang tidak memutuskan satu pun pilihan pendaftar', async () => {
    const s = await setup();
    const { applicationId } = await applyToOprec(db, s.fx, ['Acara']);
    const input = { recruitmentId: s.recruitmentId, applicationId };
    expect(
      await codesOf([s.kadivHumas, s.assessor, s.outsider], (caller) =>
        caller.placementHistory(input),
      ),
    ).toEqual(DENIED);
  });

  it('menolak pendaftar milik oprec lain', async () => {
    const s = await setup();
    const other = await setup();
    const { applicationId } = await applyToOprec(db, other.fx, ['Acara']);
    expect(
      await codeOf(
        s.admin.placementHistory({
          recruitmentId: s.recruitmentId,
          applicationId,
        }),
      ),
    ).toBe('NOT_FOUND');
  });
});

describe('appealAccept', () => {
  it('menerima pilihan yang ditolak dan mengisi organogram', async () => {
    const { s, applicant, input } = await rejected();
    await setState(s, 'masa_banding');

    expect(await s.kadivAcara.appealAccept(input)).toMatchObject({
      success: true,
    });
    expect(await decisionOf(applicant.choiceId)).toEqual({
      decision: 'terima',
      tag: 'lewat_banding',
      reason: 'Berkas susulan sah.',
      overQuotaConfirmed: false,
    });
    expect(await positionsOf(applicant.userId)).toEqual([s.acara.positionId]);
  });

  it('meminta konfirmasi sebelum melampaui kuota', async () => {
    const { s, applicant, input } = await rejected(1);
    await decidedApplicant(s, 'terima');
    await setState(s, 'masa_banding');

    expect(await s.kadivAcara.appealAccept(input)).toEqual({
      success: false,
      needsQuotaConfirm: true,
      accepted: 1,
      quota: 1,
    });
    expect((await decisionOf(applicant.choiceId))!.decision).toBe('tolak');

    await s.kadivAcara.appealAccept({ ...input, confirmOverQuota: true });
    expect(await decisionOf(applicant.choiceId)).toMatchObject({
      decision: 'terima',
      overQuotaConfirmed: true,
    });
  });

  it('menolak pilihan yang belum pernah ditolak', async () => {
    const { s, input } = await rejected();
    const other = await applyToOprec(db, s.fx, ['Acara']);
    const choice = await choiceIn(other.applicationId, s.acara.id);
    await setState(s, 'masa_banding');
    expect(
      await codeOf(s.admin.appealAccept({ ...input, choiceId: choice.id })),
    ).toBe('BAD_REQUEST');
    expect(await decisionOf(choice.id)).toBeUndefined();
  });

  it('menolak pendaftar yang sudah diterima di divisi lain', async () => {
    const s = await setup();
    const applicant = await decidedApplicant(s, 'tolak', ['Acara', 'Humas']);
    const humas = await choiceIn(applicant.applicationId, s.humas.id);
    await s.admin.decide({
      recruitmentId: s.recruitmentId,
      choiceId: humas.id,
      decision: 'terima',
    });
    await setState(s, 'masa_banding');

    expect(
      await codeOf(
        s.kadivAcara.appealAccept({
          recruitmentId: s.recruitmentId,
          choiceId: applicant.choiceId,
          reason: 'Berkas susulan sah.',
        }),
      ),
    ).toBe('BAD_REQUEST');
    expect((await decisionOf(applicant.choiceId))!.decision).toBe('tolak');
    expect((await decisionOf(humas.id))!.decision).toBe('terima');
    expect(await positionsOf(applicant.userId)).toEqual([s.humas.positionId]);
  });

  it('hanya menerima satu dari dua banding yang bersamaan', async () => {
    const s = await setup();
    const applicant = await decidedApplicant(s, 'tolak', ['Acara', 'Humas']);
    const humas = await choiceIn(applicant.applicationId, s.humas.id);
    await s.admin.decide({
      recruitmentId: s.recruitmentId,
      choiceId: humas.id,
      decision: 'tolak',
    });
    await setState(s, 'masa_banding');

    const codes = await Promise.all(
      [applicant.choiceId, humas.id].map((choiceId) =>
        codeOf(
          s.admin.appealAccept({
            recruitmentId: s.recruitmentId,
            choiceId,
            reason: 'Berkas susulan sah.',
          }),
        ),
      ),
    );

    expect(codes.filter((code) => code === 'OK')).toHaveLength(1);
    expect(codes).toContain('BAD_REQUEST');
    expect(await positionsOf(applicant.userId)).toHaveLength(1);
  });

  it('hanya untuk pengambil keputusan divisi itu', async () => {
    const { s, applicant, input } = await rejected();
    await setState(s, 'masa_banding');
    expect(
      await codesOf([s.kadivHumas, s.assessor, s.outsider], (caller) =>
        caller.appealAccept(input),
      ),
    ).toEqual(DENIED);
    expect((await decisionOf(applicant.choiceId))!.decision).toBe('tolak');
  });

  it.each(['berjalan', 'final'] as const)(
    'ditolak saat penempatan %s',
    async (state) => {
      const { s, applicant, input } = await rejected();
      await setState(s, state);
      expect(await codeOf(s.admin.appealAccept(input))).toBe('BAD_REQUEST');
      expect((await decisionOf(applicant.choiceId))!.decision).toBe('tolak');
      expect(await positionsOf(applicant.userId)).toEqual([]);
    },
  );
});

describe('directMove', () => {
  it.each([
    {
      choices: ['Acara', 'Humas'],
      tag: 'pindahan',
      origin: 'dipilih' as const,
    },
    {
      choices: ['Acara'],
      tag: 'di_luar_pilihan',
      origin: 'dialihkan' as const,
    },
  ])('memindahkan penerimaan dengan tag $tag', async (kasus) => {
    const s = await setup();
    const applicant = await decidedApplicant(s, 'terima', kasus.choices);

    await s.admin.directMove(move(s, applicant.applicationId));

    const target = await choiceIn(applicant.applicationId, s.humas.id);
    expect(target.origin).toBe(kasus.origin);
    expect(await decisionOf(target.id)).toMatchObject({
      decision: 'terima',
      tag: kasus.tag,
    });
    expect((await decisionOf(applicant.choiceId))!.decision).toBe('tolak');
    expect(await positionsOf(applicant.userId)).toEqual([s.humas.positionId]);
  });

  it('menutup permintaan pindah yang masih terbuka', async () => {
    const s = await setup();
    const applicant = await decidedApplicant(s, 'terima');
    await setState(s, 'masa_banding');
    await s.admin.transferRequest(move(s, applicant.applicationId));

    await s.admin.directMove(move(s, applicant.applicationId));

    expect(
      (await transfersOf(applicant.applicationId)).map((row) => row.status),
    ).toEqual(['dibatalkan']);
  });

  it('menolak yang belum diterima dan tujuan yang sama', async () => {
    const s = await setup();
    const waiting = await applyToOprec(db, s.fx, ['Acara']);
    expect(
      await codeOf(s.admin.directMove(move(s, waiting.applicationId))),
    ).toBe('BAD_REQUEST');

    const accepted = await decidedApplicant(s, 'terima');
    expect(
      await codeOf(
        s.admin.directMove({
          ...move(s, accepted.applicationId),
          toDivisionId: s.acara.id,
        }),
      ),
    ).toBe('BAD_REQUEST');
  });

  it('hanya untuk admin, dan tertutup setelah final', async () => {
    const s = await setup();
    const applicant = await decidedApplicant(s, 'terima');
    const input = move(s, applicant.applicationId);
    expect(
      await codesOf([s.kadivAcara, s.assessor, s.outsider], (caller) =>
        caller.directMove(input),
      ),
    ).toEqual(DENIED);
    await setState(s, 'final');
    expect(await codeOf(s.admin.directMove(input))).toBe('FORBIDDEN');
    expect(await positionsOf(applicant.userId)).toEqual([s.acara.positionId]);
  });
});

describe('transferRequest dan transferInbox', () => {
  it('mencatat permintaan tanpa memindahkan penerimaan', async () => {
    const { s, applicant, input } = await acceptedInAppeal();

    await s.kadivAcara.transferRequest(input);

    expect(await transfersOf(applicant.applicationId)).toEqual([
      {
        status: 'diminta',
        fromDivisionId: s.acara.id,
        toDivisionId: s.humas.id,
        reason: 'Lebih cocok di Humas.',
      },
    ]);
    expect(await positionsOf(applicant.userId)).toEqual([s.acara.positionId]);
  });

  it('menolak permintaan ganda dan tujuan yang sama', async () => {
    const { s, applicant, input } = await acceptedInAppeal();
    expect(
      await codeOf(
        s.kadivAcara.transferRequest({ ...input, toDivisionId: s.acara.id }),
      ),
    ).toBe('BAD_REQUEST');
    await s.kadivAcara.transferRequest(input);
    expect(await codeOf(s.kadivAcara.transferRequest(input))).toBe('CONFLICT');
    expect(await transfersOf(applicant.applicationId)).toHaveLength(1);
  });

  it('hanya boleh diajukan pengambil keputusan divisi asal', async () => {
    const { s, applicant, input } = await acceptedInAppeal();
    expect(
      await codesOf([s.kadivHumas, s.assessor, s.outsider], (caller) =>
        caller.transferRequest(input),
      ),
    ).toEqual(DENIED);
    expect(await transfersOf(applicant.applicationId)).toEqual([]);
  });

  it.each(['berjalan', 'final'] as const)(
    'permintaan ditolak saat penempatan %s',
    async (state) => {
      const { s, applicant, input } = await acceptedInAppeal();
      await setState(s, state);
      expect(await codeOf(s.admin.transferRequest(input))).toBe('BAD_REQUEST');
      expect(await transfersOf(applicant.applicationId)).toEqual([]);
    },
  );

  it('menolak pendaftar milik oprec lain', async () => {
    const { s, input } = await acceptedInAppeal();
    const other = await setup();
    const foreign = await decidedApplicant(other, 'terima');

    expect(
      await codeOf(
        s.admin.transferRequest({
          ...input,
          applicationId: foreign.applicationId,
        }),
      ),
    ).toBe('NOT_FOUND');
    expect(await transfersOf(foreign.applicationId)).toEqual([]);
  });

  it('tidak menyetujui permintaan lama atas pendaftar oprec lain', async () => {
    const { s, foreign, requestId } = await foreignRequest();

    expect(
      await codeOf(
        s.admin.transferResolve({
          recruitmentId: s.recruitmentId,
          requestId,
          resolution: 'setuju',
        }),
      ),
    ).toBe('NOT_FOUND');
    expect((await decisionOf(foreign.choiceId))!.decision).toBe('terima');
    expect(await positionsOf(foreign.userId)).toEqual([foreign.positionId]);
  });

  it('membatalkan permintaan seperti itu saat menetapkan final', async () => {
    const { s, foreign } = await foreignRequest();

    await s.admin.setPlacementState({
      recruitmentId: s.recruitmentId,
      state: 'final',
      resolution: 'setujui_semua',
    });

    expect((await decisionOf(foreign.choiceId))!.decision).toBe('terima');
    expect(await positionsOf(foreign.userId)).toEqual([foreign.positionId]);
    expect(
      (await transfersOf(foreign.applicationId)).map((row) => row.status),
    ).toEqual(['dibatalkan']);
  });

  it('kotak masuk hanya tampil bagi divisi tujuan dan admin', async () => {
    const { s, applicant, input } = await acceptedInAppeal();
    const { id } = await s.kadivAcara.transferRequest(input);
    const inbox = { recruitmentId: s.recruitmentId };

    expect(await s.kadivHumas.transferInbox(inbox)).toMatchObject([
      {
        id,
        applicationId: applicant.applicationId,
        fromLabel: 'Acara',
        toLabel: 'Humas',
        canResolve: true,
        canCancel: false,
      },
    ]);
    expect(await s.admin.transferInbox(inbox)).toMatchObject([
      { id, canResolve: true, canCancel: true },
    ]);
    expect(await s.kadivAcara.transferInbox(inbox)).toEqual([]);
    expect(await s.assessor.transferInbox(inbox)).toEqual([]);
    expect(await codeOf(s.outsider.transferInbox(inbox))).toBe('FORBIDDEN');

    await s.kadivHumas.transferResolve({
      ...inbox,
      requestId: id,
      resolution: 'tolak',
    });
    expect(await s.kadivHumas.transferInbox(inbox)).toEqual([]);
  });
});

describe('closerecList dan closerecRemove', () => {
  it('memuat closerec saja, dan mencabutnya menghapus semua jejaknya', async () => {
    const s = await setup();
    const regular = await decidedApplicant(s, 'terima');
    const closerec = await addCloserec(s);
    const input = { recruitmentId: s.recruitmentId };

    expect(await s.admin.closerecList(input)).toMatchObject([
      {
        choiceId: closerec.choiceId,
        userId: closerec.userId,
        divisionLabel: 'Acara',
        note: 'Panitia tahun lalu.',
      },
    ]);
    expect(await positionsOf(closerec.userId)).toEqual([s.acara.positionId]);

    await s.admin.closerecRemove({ ...input, choiceId: closerec.choiceId });

    expect(await s.admin.closerecList(input)).toEqual([]);
    expect(await positionsOf(closerec.userId)).toEqual([]);
    const applications = await db
      .select({ userId: schema.application.userId })
      .from(schema.application)
      .where(eq(schema.application.recruitmentId, s.recruitmentId));
    expect(applications).toEqual([{ userId: regular.userId }]);
  });

  it('mempertahankan pendaftaran biasa saat closerec-nya dicabut', async () => {
    const s = await setup();
    const applicant = await applyToOprec(db, s.fx, ['Humas']);
    const [user] = await db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, applicant.userId));
    const { id: choiceId } = await s.admin.closerecAdd({
      recruitmentId: s.recruitmentId,
      identifier: user!.email,
      divisionId: s.acara.id,
    });

    await s.admin.closerecRemove({ recruitmentId: s.recruitmentId, choiceId });

    expect(
      (await choicesOf(db, applicant.applicationId)).map((c) => c.divisionId),
    ).toEqual([s.humas.id]);
  });

  it('menolak mencabut pilihan yang bukan closerec', async () => {
    const s = await setup();
    const regular = await decidedApplicant(s, 'terima');
    expect(
      await codeOf(
        s.admin.closerecRemove({
          recruitmentId: s.recruitmentId,
          choiceId: regular.choiceId,
        }),
      ),
    ).toBe('BAD_REQUEST');
    expect(await positionsOf(regular.userId)).toEqual([s.acara.positionId]);
  });

  it('hanya untuk admin, dan pencabutan tertutup setelah final', async () => {
    const s = await setup();
    await applyToOprec(db, s.fx, ['Acara']);
    const closerec = await addCloserec(s);
    const input = { recruitmentId: s.recruitmentId };
    const remove = { ...input, choiceId: closerec.choiceId };
    expect(
      await codesOf([s.kadivAcara, s.assessor, s.outsider], (caller) =>
        caller.closerecList(input),
      ),
    ).toEqual(DENIED);
    expect(
      await codesOf([s.kadivAcara, s.assessor, s.outsider], (caller) =>
        caller.closerecRemove(remove),
      ),
    ).toEqual(DENIED);
    await setState(s, 'final');
    expect(await codeOf(s.admin.closerecRemove(remove))).toBe('FORBIDDEN');
    expect(await positionsOf(closerec.userId)).toEqual([s.acara.positionId]);
  });
});

describe('visibilitySettings dan visibilitySave', () => {
  it('menyimpan bawaan dan mengganti seluruh pengecualian', async () => {
    const s = await setup();
    const input = { recruitmentId: s.recruitmentId };
    await s.admin.visibilitySave({
      ...input,
      default: false,
      overrides: [rule(s.acara.id, s.humas.id, true)],
    });
    // Tanpa `default`, nilai bawaan yang tersimpan tidak berubah.
    await s.admin.visibilitySave({
      ...input,
      overrides: [rule(s.humas.id, s.acara.id, true)],
    });

    const settings = await s.admin.visibilitySettings(input);
    expect(settings.default).toBe(false);
    expect(settings.divisions.map((row) => row.label)).toEqual([
      'Acara',
      'Humas',
    ]);
    expect(settings.overrides).toEqual([rule(s.humas.id, s.acara.id, true)]);
  });

  it('menolak divisi asing dan divisi yang sama', async () => {
    const s = await setup();
    const other = await setup();
    const save = (targetDivisionId: string) =>
      codeOf(
        s.admin.visibilitySave({
          recruitmentId: s.recruitmentId,
          overrides: [rule(s.acara.id, targetDivisionId, true)],
        }),
      );
    expect(await save(other.humas.id)).toBe('BAD_REQUEST');
    expect(await save(s.acara.id)).toBe('BAD_REQUEST');
    expect(
      await db
        .select()
        .from(schema.recruitmentVisibilityOverride)
        .where(
          eq(
            schema.recruitmentVisibilityOverride.recruitmentId,
            s.recruitmentId,
          ),
        ),
    ).toEqual([]);
  });

  it('hanya untuk admin', async () => {
    const s = await setup();
    const input = { recruitmentId: s.recruitmentId };
    expect(
      await codesOf([s.kadivAcara, s.assessor, s.outsider], (caller) =>
        caller.visibilitySettings(input),
      ),
    ).toEqual(DENIED);
    expect(
      await codesOf([s.kadivAcara, s.assessor, s.outsider], (caller) =>
        caller.visibilitySave({ ...input, default: false }),
      ),
    ).toEqual(DENIED);
  });

  // Pengaturan visibilitas tidak mengubah penempatan, jadi tidak dikunci.
  it('tetap bisa disimpan setelah penempatan final', async () => {
    const s = await setup();
    await setState(s, 'final');
    const input = { recruitmentId: s.recruitmentId };
    await s.admin.visibilitySave({ ...input, default: false });
    expect((await s.admin.visibilitySettings(input)).default).toBe(false);
  });
});
