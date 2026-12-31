/**
 * Status penempatan diperiksa di bawah kunci baris oprec: keputusan yang datang
 * bersamaan dengan penetapan final tidak boleh tertulis setelahnya.
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '~/server/db/schema';
import {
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

async function setup() {
  const fx = await createOprecFixture(db, {
    settings: { closerecEnabled: true },
  });
  const admin = callerFor(db, fx.owner).oprec;
  const applicant = await applyToOprec(db, fx, ['Acara']);
  const [choice] = await choicesOf(db, applicant.applicationId);
  return { fx, admin, applicant, choiceId: choice!.id };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function setState(s: Setup, placementState: 'berjalan' | 'masa_banding') {
  // eslint-disable-next-line drizzle/enforce-update-with-where
  await db
    .update(schema.recruitment)
    .set({ placementState })
    .where(eq(schema.recruitment.id, s.fx.recruitmentId));
}

const decide = (s: Setup, decision: 'terima' | 'tolak') =>
  s.admin.decide({
    recruitmentId: s.fx.recruitmentId,
    choiceId: s.choiceId,
    decision,
  });

/** Jalankan `call` tepat saat koneksi lain menetapkan final. */
const whileFinalizing = (s: Setup, call: () => Promise<unknown>) =>
  codeOf(
    raceWithCommittedUpdate(
      (tx) =>
        tx`update anmategra_recruitment set placement_state = 'final' where id = ${s.fx.recruitmentId}`,
      call,
    ),
  );

/** Semua yang bisa ditulis mutasi penempatan, untuk membuktikan tak ada yang berubah. */
async function snapshot() {
  const [decisions, placements, transfers, choices] = [
    await db.select().from(schema.placementDecision),
    await db.select().from(schema.placement),
    await db.select().from(schema.transferRequest),
    await db.select().from(schema.applicationChoice),
  ];
  return { decisions, placements, transfers, choices };
}

async function raceFinal(s: Setup, call: () => Promise<unknown>) {
  const before = JSON.stringify(await snapshot());
  const code = await whileFinalizing(s, call);
  return { code, changed: JSON.stringify(await snapshot()) !== before };
}

describe('mutasi penempatan yang bersamaan dengan penetapan final', () => {
  it('decide ditolak', async () => {
    const s = await setup();
    expect(await raceFinal(s, () => decide(s, 'terima'))).toEqual({
      code: 'FORBIDDEN',
      changed: false,
    });
  });

  it('autofillCommit ditolak', async () => {
    const s = await setup();
    // eslint-disable-next-line drizzle/enforce-update-with-where
    await db
      .update(schema.applicationChoice)
      .set({ computedStatus: 'lolos', score: '90' })
      .where(eq(schema.applicationChoice.id, s.choiceId));
    expect(
      await raceFinal(s, () =>
        s.admin.autofillCommit({ recruitmentId: s.fx.recruitmentId }),
      ),
    ).toEqual({ code: 'FORBIDDEN', changed: false });
  });

  it('appealAccept ditolak', async () => {
    const s = await setup();
    await decide(s, 'tolak');
    await setState(s, 'masa_banding');
    expect(
      await raceFinal(s, () =>
        s.admin.appealAccept({
          recruitmentId: s.fx.recruitmentId,
          choiceId: s.choiceId,
          reason: 'Berkas susulan sah.',
        }),
      ),
    ).toEqual({ code: 'BAD_REQUEST', changed: false });
  });

  it('directMove ditolak', async () => {
    const s = await setup();
    await decide(s, 'terima');
    expect(
      await raceFinal(s, () =>
        s.admin.directMove({
          recruitmentId: s.fx.recruitmentId,
          applicationId: s.applicant.applicationId,
          toDivisionId: s.fx.divisions.Humas!.id,
          reason: 'Kebutuhan Humas.',
        }),
      ),
    ).toEqual({ code: 'FORBIDDEN', changed: false });
  });

  it('transferRequest ditolak', async () => {
    const s = await setup();
    await decide(s, 'terima');
    await setState(s, 'masa_banding');
    expect(
      await raceFinal(s, () =>
        s.admin.transferRequest({
          recruitmentId: s.fx.recruitmentId,
          applicationId: s.applicant.applicationId,
          toDivisionId: s.fx.divisions.Humas!.id,
          reason: 'Lebih cocok di Humas.',
        }),
      ),
    ).toEqual({ code: 'BAD_REQUEST', changed: false });
  });

  it('closerecAdd dan closerecRemove ditolak', async () => {
    const s = await setup();
    const user = await createUser(db);
    await createMahasiswa(db, user.id);
    const add = () =>
      s.admin.closerecAdd({
        recruitmentId: s.fx.recruitmentId,
        identifier: user.email,
        divisionId: s.fx.divisions.Acara!.id,
      });
    expect(await raceFinal(s, add)).toEqual({
      code: 'FORBIDDEN',
      changed: false,
    });

    await setState(s, 'berjalan');
    const { id: choiceId } = await add();
    expect(
      await raceFinal(s, () =>
        s.admin.closerecRemove({ recruitmentId: s.fx.recruitmentId, choiceId }),
      ),
    ).toEqual({ code: 'FORBIDDEN', changed: false });
  });
});

describe('urutan kunci penempatan', () => {
  it('memutuskan permintaan pindah menunggu kunci oprec sebelum mengunci permintaan', async () => {
    const s = await setup();
    await decide(s, 'terima');
    await setState(s, 'masa_banding');
    const { id: requestId } = await s.admin.transferRequest({
      recruitmentId: s.fx.recruitmentId,
      applicationId: s.applicant.applicationId,
      toDivisionId: s.fx.divisions.Humas!.id,
      reason: 'Lebih cocok di Humas.',
    });
    // Urutan setPlacementState: oprec dulu, lalu permintaan pindah. Bila
    // transferResolve mengunci permintaan lebih dulu, keduanya saling tunggu.
    const code = await codeOf(
      raceWithCommittedUpdate(
        (tx) =>
          tx`select id from anmategra_recruitment where id = ${s.fx.recruitmentId} for update`,
        () =>
          s.admin.transferResolve({
            recruitmentId: s.fx.recruitmentId,
            requestId,
            resolution: 'setuju',
          }),
        (tx) =>
          tx`update anmategra_transfer_request set status = 'dibatalkan' where id = ${requestId}`,
      ),
    );
    expect(code).toBe('BAD_REQUEST');
  });
});
