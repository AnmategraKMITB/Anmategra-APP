/**
 * Perpindahan status oprec tidak boleh bertentangan dengan penempatan, form,
 * dan kegiatan pemiliknya (#580).
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '~/server/db/schema';
import {
  type Actor,
  type OprecFixture,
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

async function setup(open = true) {
  const fx = await createOprecFixture(db, {
    settings: { closerecEnabled: true },
    open,
  });
  const caller = callerFor(db, fx.owner);
  const { recruitmentId } = fx;
  return {
    fx,
    form: caller.form,
    oprec: caller.oprec,
    status: (status: 'draft' | 'open' | 'closed') =>
      caller.oprec.setStatus({ recruitmentId, status }),
    placement: (state: 'berjalan' | 'masa_banding' | 'final') =>
      caller.oprec.setPlacementState({ recruitmentId, state }),
  };
}

async function setEventStatus(fx: OprecFixture, status: 'On going' | 'Ended') {
  // eslint-disable-next-line drizzle/enforce-update-with-where
  await db
    .update(schema.events)
    .set({ status })
    .where(eq(schema.events.id, fx.eventId));
}

async function student(): Promise<Actor> {
  const user = await createUser(db);
  await createMahasiswa(db, user.id);
  return { id: user.id, role: 'mahasiswa' };
}

describe('membuka lagi pendaftaran', () => {
  it('ditolak selama masa banding dan final, juga lewat form', async () => {
    const s = await setup();
    await applyToOprec(db, s.fx, ['Acara']);
    await s.status('closed');
    const publish = () =>
      s.form.setStatus({ formId: s.fx.formId, status: 'Published' });

    await s.placement('masa_banding');
    expect(await codeOf(s.status('open'))).toBe('CONFLICT');
    expect(await codeOf(publish())).toBe('CONFLICT');

    await s.placement('final');
    expect(await codeOf(s.status('open'))).toBe('CONFLICT');
    expect(await codeOf(publish())).toBe('CONFLICT');
  });

  it('jalur perpanjangan: tarik rilis, berjalan, lalu buka lagi', async () => {
    const s = await setup();
    const { recruitmentId } = s.fx;
    await applyToOprec(db, s.fx, ['Acara']);
    await s.status('closed');
    await s.placement('masa_banding');
    await s.placement('final');
    await s.oprec.resultsRelease({ recruitmentId });

    await s.placement('masa_banding');
    expect(await codeOf(s.placement('berjalan'))).toBe('CONFLICT');
    await s.oprec.resultsWithdraw({
      recruitmentId,
      reason: 'Pendaftaran diperpanjang.',
    });
    await s.placement('berjalan');
    await s.status('open');

    const late = await applyToOprec(db, s.fx, ['Humas']);
    expect(late.applicationId).toBeTruthy();
  });

  it('masa banding ditolak selama pendaftaran masih dibuka', async () => {
    const s = await setup();
    await applyToOprec(db, s.fx, ['Acara']);
    expect(await codeOf(s.placement('masa_banding'))).toBe('CONFLICT');

    const overview = await s.oprec.placementOverview({
      recruitmentId: s.fx.recruitmentId,
    });
    expect(overview.moves).toEqual([
      {
        to: 'masa_banding',
        enabled: false,
        reason: 'Tutup pendaftaran dulu sebelum masuk masa banding.',
      },
    ]);
  });
});

describe('penempatan sebelum ada pendaftar', () => {
  it('semua mutasi ditolak selama pendaftaran dibuka tanpa pendaftar', async () => {
    const s = await setup();
    const { recruitmentId, divisions } = s.fx;
    const user = await createUser(db);
    await createMahasiswa(db, user.id);

    const codes = [
      await codeOf(s.oprec.autofillCommit({ recruitmentId })),
      await codeOf(
        s.oprec.closerecAdd({
          recruitmentId,
          identifier: user.email,
          divisionId: divisions.Acara!.id,
        }),
      ),
      await codeOf(
        s.oprec.decide({
          recruitmentId,
          choiceId: 'tidak-ada',
          decision: 'terima',
        }),
      ),
      await codeOf(
        s.oprec.directMove({
          recruitmentId,
          applicationId: 'tidak-ada',
          toDivisionId: divisions.Acara!.id,
          reason: 'Uji.',
        }),
      ),
      await codeOf(
        s.oprec.closerecRemove({ recruitmentId, choiceId: 'tidak-ada' }),
      ),
      await codeOf(s.placement('masa_banding')),
    ];
    expect(codes).toEqual(Array<string>(6).fill('FORBIDDEN'));
  });

  it('terbuka setelah pendaftaran ditutup', async () => {
    const s = await setup();
    await s.status('closed');
    const user = await createUser(db);
    await createMahasiswa(db, user.id);
    const add = s.oprec.closerecAdd({
      recruitmentId: s.fx.recruitmentId,
      identifier: user.email,
      divisionId: s.fx.divisions.Acara!.id,
    });
    expect(await codeOf(add)).toBe('OK');
  });

  it('tetap dapat dipakai saat pendaftaran dibuka bila sudah ada pendaftar', async () => {
    const s = await setup();
    const applicant = await applyToOprec(db, s.fx, ['Acara']);
    const [choice] = await choicesOf(db, applicant.applicationId);
    const decide = s.oprec.decide({
      recruitmentId: s.fx.recruitmentId,
      choiceId: choice!.id,
      decision: 'terima',
    });
    expect(await codeOf(decide)).toBe('OK');
  });
});

describe('oprec draf', () => {
  it('tidak bisa langsung ditutup, dan formnya tetap draf', async () => {
    const s = await setup(false);
    expect(await codeOf(s.status('closed'))).toBe('BAD_REQUEST');
    const rec = await s.oprec.get({ recruitmentId: s.fx.recruitmentId });
    expect(rec.status).toBe('draft');
  });

  it('tidak bisa dituju selama penempatan belum kembali berjalan', async () => {
    const s = await setup();
    await s.status('closed');
    await s.placement('masa_banding');
    expect(await codeOf(s.status('draft'))).toBe('CONFLICT');
    await s.placement('berjalan');
    expect(await codeOf(s.status('draft'))).toBe('OK');
  });
});

describe('kegiatan yang sudah selesai', () => {
  it('menolak pendaftar, dan menerima lagi setelah statusnya dikoreksi', async () => {
    const s = await setup();
    await setEventStatus(s.fx, 'Ended');
    const caller = callerFor(db, await student());
    const submit = () =>
      caller.form.submit({
        formId: s.fx.formId,
        answers: [
          {
            fieldId: s.fx.unitChoiceFieldId,
            value: [s.fx.divisions.Acara!.id],
          },
        ],
      });
    await expect(submit()).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'Kegiatan ini sudah selesai, jadi tidak menerima pendaftaran.',
    });

    await setEventStatus(s.fx, 'On going');
    expect(await codeOf(submit())).toBe('OK');
  });

  it('menolak pembukaan pendaftaran, juga lewat form', async () => {
    const s = await setup(false);
    await setEventStatus(s.fx, 'Ended');
    await expect(s.status('open')).rejects.toThrow('sudah selesai');
    await expect(
      s.form.setStatus({ formId: s.fx.formId, status: 'Published' }),
    ).rejects.toThrow('sudah selesai');
  });
});
