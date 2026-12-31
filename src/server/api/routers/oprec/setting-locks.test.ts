/** Pengaturan oprec terkunci menurut keadaannya (#582). */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '~/server/db/schema';
import {
  type OprecFixture,
  applyToOprec,
  callerFor,
  codeOf,
  createOprecFixture,
} from '~/test/oprec-fixture';
import {
  createMahasiswa,
  createTestDb,
  createUser,
  raceWithCommittedUpdate,
  resetDb,
} from '~/test/test-db';

const { db, close } = createTestDb();

beforeEach(async () => {
  await resetDb(db);
});
afterAll(async () => {
  await close();
});

type State = 'berjalan' | 'masa_banding' | 'final';

async function setup() {
  const fx = await createOprecFixture(db, { maxChoices: 2 });
  const { oprec } = callerFor(db, fx.owner);
  const { recruitmentId } = fx;
  return {
    fx,
    oprec,
    update: (settings: Parameters<typeof oprec.update>[0]['settings']) =>
      codeOf(oprec.update({ recruitmentId, settings })),
    setState: async (placementState: State) => {
      // eslint-disable-next-line drizzle/enforce-update-with-where
      await db
        .update(schema.recruitment)
        .set({ placementState })
        .where(eq(schema.recruitment.id, recruitmentId));
    },
  };
}

const storedOf = async (fx: OprecFixture) =>
  (
    await db
      .select()
      .from(schema.recruitment)
      .where(eq(schema.recruitment.id, fx.recruitmentId))
  )[0]!;

/** Nilai yang berbeda dari bawaan fixture untuk tiap pengaturan penilaian. */
async function scoringChanges(fx: OprecFixture) {
  const now = await storedOf(fx);
  return [
    {
      scoringMode:
        now.scoringMode === 'skor'
          ? ('keputusan_langsung' as const)
          : ('skor' as const),
    },
    {
      statusMethod:
        now.statusMethod === 'ambang'
          ? ('peringkat_kuota' as const)
          : ('ambang' as const),
    },
    { statusMinScore: now.statusMinScore + 1 },
    {
      scoreSource:
        now.scoreSource === 'umum' ? ('divisi' as const) : ('umum' as const),
    },
    { weightUmum: now.weightUmum === 10 ? 20 : 10 },
    { minReviewers: now.minReviewers + 1 },
    {
      assessorMode:
        now.assessorMode === 'umum' ? ('ketua' as const) : ('umum' as const),
    },
    { headDecides: !now.headDecides },
    { hasGugur: !now.hasGugur },
    { stagedPlacement: !now.stagedPlacement },
  ];
}

describe('pilihan pendaftar', () => {
  it('terkunci setelah ada pendaftar, kecuali nilainya tidak berubah', async () => {
    const s = await setup();
    expect(await s.update({ maxChoices: 1 })).toBe('OK');
    expect(await s.update({ maxChoices: 2, allowRedirect: true })).toBe('OK');

    await applyToOprec(db, s.fx, ['Acara']);
    expect(await s.update({ maxChoices: 1 })).toBe('CONFLICT');
    expect(await s.update({ minChoices: 2 })).toBe('CONFLICT');
    expect(await s.update({ allowRedirect: false })).toBe('CONFLICT');
    expect(
      await s.update({ name: 'Nama Baru', maxChoices: 2, allowRedirect: true }),
    ).toBe('OK');
  });
});

describe('aturan penilaian', () => {
  it('tiap pengaturan ditolak sejak masa banding dan terbuka lagi saat berjalan', async () => {
    const s = await setup();
    const changes = await scoringChanges(s.fx);
    const tryAll = () => Promise.all(changes.map((change) => s.update(change)));

    await s.setState('masa_banding');
    expect(new Set(await tryAll())).toEqual(new Set(['CONFLICT']));
    await s.setState('final');
    expect(new Set(await tryAll())).toEqual(new Set(['CONFLICT']));
    await s.setState('berjalan');
    expect(new Set(await tryAll())).toEqual(new Set(['OK']));
  });

  it('kriteria: tambah, ubah, hapus, dan impor mengikuti kunci yang sama', async () => {
    const s = await setup();
    const { recruitmentId } = s.fx;
    const save = (name: string, criterionId?: string) =>
      s.oprec.criterionSave({
        recruitmentId,
        scope: 'umum',
        name,
        kind: 'skor',
        weight: 50,
        fieldIds: [],
        ...(criterionId ? { criterionId } : {}),
      });
    const { id } = await save('Motivasi');
    const attempts = async () => [
      await codeOf(save('Komitmen')),
      await codeOf(save('Motivasi baru', id)),
      await codeOf(s.oprec.criteriaImportApply({ recruitmentId, rows: [] })),
      await codeOf(s.oprec.criterionDelete({ recruitmentId, criterionId: id })),
    ];

    await s.setState('masa_banding');
    expect(await attempts()).toEqual(Array<string>(4).fill('CONFLICT'));
    await s.setState('berjalan');
    expect(await attempts()).toEqual(Array<string>(4).fill('OK'));
  });

  it('tim penilai: tambah dan hapus mengikuti kunci yang sama', async () => {
    const s = await setup();
    const { recruitmentId } = s.fx;
    const add = async () => {
      const user = await createUser(db);
      return s.oprec.assessorAdd({ recruitmentId, identifier: user.email });
    };
    const { id: assessorId } = await add();
    const remove = () => s.oprec.assessorRemove({ recruitmentId, assessorId });

    await s.setState('final');
    expect([await codeOf(add()), await codeOf(remove())]).toEqual([
      'CONFLICT',
      'CONFLICT',
    ]);
    await s.setState('berjalan');
    expect([await codeOf(add()), await codeOf(remove())]).toEqual(['OK', 'OK']);
  });
});

describe('closerec dan pengaturan bebas', () => {
  it('closerec terkunci hanya saat final', async () => {
    const s = await setup();
    const { closerecEnabled } = await storedOf(s.fx);
    await s.setState('final');
    expect(await s.update({ closerecEnabled: !closerecEnabled })).toBe(
      'CONFLICT',
    );
    await s.setState('masa_banding');
    expect(await s.update({ closerecEnabled: !closerecEnabled })).toBe('OK');
  });

  it('nama, akses Hasil, dan isian bebas lain tetap bisa diubah setelah final', async () => {
    const s = await setup();
    await s.setState('final');
    expect(
      await s.update({
        name: 'Nama Baru',
        resultsAccess: 'admin',
        blind: true,
        allowEarlyAssessment: true,
        visibilityDefault: true,
      }),
    ).toBe('OK');
    expect(await storedOf(s.fx)).toMatchObject({
      name: 'Nama Baru',
      resultsAccess: 'admin',
    });
  });
});

describe('pengiriman form bersamaan dengan perubahan batas pilihan', () => {
  it('tidak menghasilkan pendaftar di luar batas', async () => {
    const s = await setup();
    const { fx } = s;
    const user = await createUser(db);
    await createMahasiswa(db, user.id);
    const caller = callerFor(db, { id: user.id, role: 'mahasiswa' });
    const code = await codeOf(
      raceWithCommittedUpdate(
        (tx) =>
          tx`update anmategra_recruitment set max_choices = 1 where id = ${fx.recruitmentId}`,
        () =>
          caller.form.submit({
            formId: fx.formId,
            answers: [
              {
                fieldId: fx.unitChoiceFieldId,
                value: [fx.divisions.Acara!.id, fx.divisions.Humas!.id],
              },
            ],
          }),
      ),
    );
    expect(code).toBe('BAD_REQUEST');
    expect(await db.select().from(schema.application)).toHaveLength(0);
  });
});
