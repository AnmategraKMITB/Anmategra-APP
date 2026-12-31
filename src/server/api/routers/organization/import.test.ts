/** Impor organogram mewajibkan daftar pemegang hak menilai diperiksa. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createCallerFactory } from '~/server/api/trpc';
import * as schema from '~/server/db/schema';
import {
  createEvent,
  createLembaga,
  createMahasiswa,
  createTestDb,
  createUser,
  resetDb,
} from '~/test/test-db';

import { organizationImportRouter } from './import';
import { applyDecisions, assessorsOf } from './import-plan';

const { db, close } = createTestDb();

beforeEach(async () => {
  await resetDb(db);
});
afterAll(async () => {
  await close();
});

async function setup() {
  const owner = await createUser(db, { role: 'lembaga' });
  const lembaga = await createLembaga(db, owner.id);
  const event = await createEvent(db, lembaga.id);
  const members = await Promise.all(
    ['Kadiv', 'Staf'].map(async (position) => {
      const user = await createUser(db, { name: `Orang ${position}` });
      await createMahasiswa(db, user.id);
      await db.insert(schema.keanggotaan).values({
        id: crypto.randomUUID(),
        event_id: event.id,
        user_id: user.id,
        division: 'Acara',
        position,
        description: '',
      });
      return { position, id: user.id };
    }),
  );
  const session = {
    user: { id: owner.id, role: 'lembaga', lembagaId: lembaga.id },
    expires: '',
  };
  const caller = createCallerFactory(organizationImportRouter)(
    // eslint-disable-next-line typescript/no-unsafe-type-assertion
    { db, session, headers: new Headers() } as never,
  );
  const preview = await caller.preview({ periodId: event.id });
  const decisions = {
    units: preview.plan.units.map((u) => ({ key: u.key, name: u.name })),
    positions: preview.plan.positions.map(({ key, title, rank, kind }) => ({
      key,
      title,
      rank,
      kind,
    })),
  };
  const commit = (
    reviewedAssessors: { userId: string; positionKey: string }[],
  ) =>
    caller.commit({
      periodId: event.id,
      fingerprint: preview.fingerprint,
      reviewedAssessors,
      ...decisions,
    });
  return { event, members, preview, decisions, commit };
}

const placed = () => db.select().from(schema.placement);

describe('impor organogram', () => {
  it('pratinjau memuat nama orang dan rank yang memberi hak menilai', async () => {
    const { preview, members } = await setup();
    expect(new Set(preview.people.map((row) => row.userId))).toEqual(
      new Set(members.map((row) => row.id)),
    );
    expect(preview.people.every((row) => row.name && row.nim)).toBe(true);
    expect(preview.aboveStaffRanks).toEqual(['head', 'vice', 'coordinator']);
  });

  it('ditolak bila daftarnya belum diperiksa, tanpa menyimpan apa pun', async () => {
    const { commit } = await setup();
    await expect(commit([])).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(await placed()).toHaveLength(0);
  });

  it('berhasil bila daftar yang diperiksa sama', async () => {
    const { event, members, preview, decisions, commit } = await setup();
    const reviewed = assessorsOf(
      applyDecisions(preview.plan, decisions),
      preview.aboveStaffRanks,
    );
    expect(reviewed.map((row) => row.userId)).toEqual([
      members.find((row) => row.position === 'Kadiv')!.id,
    ]);
    await commit(
      reviewed.map(({ userId, positionKey }) => ({ userId, positionKey })),
    );
    expect(await placed()).toHaveLength(2);
    const [structure] = await db
      .select()
      .from(schema.organizationStructure)
      .where(eq(schema.organizationStructure.eventId, event.id));
    expect(structure?.is_active).toBe(true);
  });
});
