/** Hibah akses terhadap klik ganda dan pencabutan berulang (#583). */
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCallerFactory } from '~/server/api/trpc';
import { accessGrant, adminAudit } from '~/server/db/schema';
import {
  createEvent,
  createLembaga,
  createTestDb,
  createUser,
  grantAccess,
  raceWithCommittedUpdate,
  resetDb,
} from '~/test/test-db';

import { adminConsoleRouter } from './admin-console';
import { adminGrantRouter } from './admin-grant';

// eslint-disable-next-line vitest/hoisted-apis-on-top
await vi.mock('~/env', () => ({
  env: { SUPERADMIN_EMAILS: [], APP_ENV: 'development' },
}));

const { db, close } = createTestDb();

beforeEach(async () => {
  await resetDb(db);
});
afterAll(async () => {
  await close();
});

async function setup() {
  const ownerUser = await createUser(db, { role: 'lembaga' });
  const lembaga = await createLembaga(db, ownerUser.id);
  const event = await createEvent(db, lembaga.id);
  const target = await createUser(db);
  const adminUser = await createUser(db, { role: 'admin' });
  const ctxFor = (user: Record<string, string>) =>
    // eslint-disable-next-line typescript/no-unsafe-type-assertion
    ({ db, session: { user, expires: '' }, headers: new Headers() }) as never;
  return {
    lembaga,
    event,
    target,
    owner: createCallerFactory(adminGrantRouter)(
      ctxFor({ id: ownerUser.id, role: 'lembaga', lembagaId: lembaga.id }),
    ),
    console: createCallerFactory(adminConsoleRouter)(
      ctxFor({ id: adminUser.id, role: 'admin' }),
    ),
  };
}

const grantsOf = (userId: string) =>
  db.select().from(accessGrant).where(eq(accessGrant.userId, userId));

/** Jalankan `call` saat hibah yang sama sedang disisipkan koneksi lain. */
const whileGranting = <T>(
  userId: string,
  scope: { lembagaId?: string; periodId?: string },
  call: () => Promise<T>,
) =>
  raceWithCommittedUpdate(
    (tx) => tx`
      insert into anmategra_access_grant (id, user_id, lembaga_id, period_id)
      values (${crypto.randomUUID()}, ${userId}, ${scope.lembagaId ?? null}, ${scope.periodId ?? null})
    `,
    call,
  );

describe('dua pemberian serentak', () => {
  it('grantLembagaAdmin menghasilkan satu hibah aktif', async () => {
    const s = await setup();
    await whileGranting(s.target.id, { lembagaId: s.lembaga.id }, () =>
      s.owner.grantLembagaAdmin({
        lembagaId: s.lembaga.id,
        identifier: s.target.email,
        features: ['oprec'],
        propagate: false,
      }),
    );
    expect(await grantsOf(s.target.id)).toMatchObject([
      { status: 'active', features: ['oprec'] },
    ]);
  });

  it('grantEventAdmin menghasilkan satu hibah aktif', async () => {
    const s = await setup();
    await whileGranting(s.target.id, { periodId: s.event.id }, () =>
      s.owner.grantEventAdmin({
        lembagaId: s.lembaga.id,
        eventId: s.event.id,
        identifier: s.target.email,
        features: ['oprec'],
      }),
    );
    expect(await grantsOf(s.target.id)).toMatchObject([
      { status: 'active', features: ['oprec'] },
    ]);
  });

  it('hibah lewat konsol admin menghasilkan satu hibah aktif', async () => {
    const s = await setup();
    await whileGranting(s.target.id, { lembagaId: s.lembaga.id }, () =>
      s.console.grantSet({
        kind: 'lembaga',
        targetId: s.lembaga.id,
        identifier: s.target.email,
        features: ['oprec'],
        propagate: false,
        revoke: false,
      }),
    );
    expect(await grantsOf(s.target.id)).toMatchObject([
      { status: 'active', features: ['oprec'] },
    ]);
  });
});

describe('pencabutan ulang', () => {
  it('grantRevokeById tidak mengubah data dan tidak menambah audit', async () => {
    const s = await setup();
    const grant = await grantAccess(db, {
      userId: s.target.id,
      lembagaId: s.lembaga.id,
    });
    await s.console.grantRevokeById({ grantId: grant.id });
    const first = await grantsOf(s.target.id);
    expect(first).toMatchObject([{ status: 'revoked' }]);
    expect(await db.select().from(adminAudit)).toHaveLength(1);

    await s.console.grantRevokeById({ grantId: grant.id });
    expect(await grantsOf(s.target.id)).toEqual(first);
    expect(await db.select().from(adminAudit)).toHaveLength(1);
  });

  it('lewat konsol admin per akun juga tidak menambah audit', async () => {
    const s = await setup();
    await grantAccess(db, { userId: s.target.id, lembagaId: s.lembaga.id });
    const revoke = () =>
      s.console.grantSet({
        kind: 'lembaga',
        targetId: s.lembaga.id,
        identifier: s.target.email,
        features: ['admin'],
        propagate: false,
        revoke: true,
      });
    await revoke();
    const first = await grantsOf(s.target.id);
    await revoke();
    expect(await grantsOf(s.target.id)).toEqual(first);
    expect(await db.select().from(adminAudit)).toHaveLength(1);
  });

  it('memberi lagi setelah dicabut memakai baris yang sama', async () => {
    const s = await setup();
    const grant = await grantAccess(db, {
      userId: s.target.id,
      lembagaId: s.lembaga.id,
      status: 'revoked',
    });
    await s.owner.grantLembagaAdmin({
      lembagaId: s.lembaga.id,
      identifier: s.target.email,
      features: ['oprec'],
      propagate: false,
    });
    expect(await grantsOf(s.target.id)).toMatchObject([
      { id: grant.id, status: 'active', revokedAt: null, revokedBy: null },
    ]);
  });
});
