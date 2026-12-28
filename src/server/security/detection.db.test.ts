import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  securityEvent,
  securityIncident,
  securityRateLimit,
  users,
} from '~/server/db/schema';
import { createTestDb, createUser, resetDb } from '~/test/test-db';

import { runDetection } from './detection';
import { recordSecurityEvent } from './events';
import { consumeRateLimit } from './rate-limit';

vi.mock('~/env', () => ({
  env: { SUPERADMIN_EMAILS: [], APP_ENV: 'development' },
}));

const { db, close } = createTestDb();
const now = () => new Date();

beforeEach(async () => {
  await resetDb(db);
  await db.delete(securityEvent).where(sql`true`);
  await db.delete(securityIncident).where(sql`true`);
  await db.delete(securityRateLimit).where(sql`true`);
});
afterAll(async () => {
  await close();
});

const fail = (ip: string, entity?: string) =>
  recordSecurityEvent(
    { type: 'login_failure', severity: 'low', ip, entity },
    db as never,
  );

describe('D01 brute force', () => {
  it('membuat satu insiden dari 10 kegagalan satu IP, dan tidak ganda saat dijalankan ulang', async () => {
    for (let i = 0; i < 10; i++) await fail('6.6.6.6', 'azure-ad:bad-domain');
    const first = await runDetection(db as never, now());
    expect(first.filter((i) => i.ruleId === 'D01')).toHaveLength(1);
    const again = await runDetection(db as never, now());
    expect(again.filter((i) => i.ruleId === 'D01')).toHaveLength(0);
    const all = await db
      .select()
      .from(securityIncident)
      .where(eq(securityIncident.ruleId, 'D01'));
    expect(all).toHaveLength(1);
    expect(all[0]?.relatedEvents).toHaveLength(10);
  });

  it('tidak memicu di bawah ambang', async () => {
    for (let i = 0; i < 9; i++) await fail('7.7.7.7', 'x');
    const out = await runDetection(db as never, now());
    expect(out.filter((i) => i.ruleId === 'D01')).toHaveLength(0);
  });
});

describe('D02 password spray', () => {
  it('memicu bila satu IP menarget >=5 akun berbeda', async () => {
    for (let i = 0; i < 5; i++) await fail('8.8.8.8', `acct-${i}`);
    const out = await runDetection(db as never, now());
    expect(out.some((i) => i.ruleId === 'D02')).toBe(true);
  });
});

describe('D03 eskalasi hak akses', () => {
  it('memicu bila perubahan role dilakukan non-superadmin', async () => {
    const op = await createUser(db, { role: 'mahasiswa' });
    await recordSecurityEvent(
      { type: 'role_change', actorId: op.id, entity: 'target' },
      db as never,
    );
    const out = await runDetection(db as never, now());
    expect(out.some((i) => i.ruleId === 'D03')).toBe(true);
  });
});

describe('D04 ekspor massal', () => {
  it('memicu pada >=5 ekspor oleh satu akun', async () => {
    const u = await createUser(db);
    for (let i = 0; i < 5; i++) {
      await recordSecurityEvent(
        { type: 'csv_export', actorId: u.id, entity: `f${i}` },
        db as never,
      );
    }
    const out = await runDetection(db as never, now());
    expect(out.some((i) => i.ruleId === 'D04')).toBe(true);
  });
});

describe('D07 demo di produksi', () => {
  it('memicu pada demo_login_in_prod', async () => {
    await recordSecurityEvent(
      { type: 'demo_login_in_prod', severity: 'high' },
      db as never,
    );
    const out = await runDetection(db as never, now());
    expect(out.some((i) => i.ruleId === 'D07')).toBe(true);
  });
});

describe('rate limit', () => {
  it('menolak setelah melewati batas dan reset di window baru', async () => {
    const rule = { name: 'test', limit: 3, windowSec: 60 };
    const results: boolean[] = [];
    for (let i = 0; i < 5; i++)
      results.push((await consumeRateLimit(rule, 'ip-1', db as never)).allowed);
    expect(results).toEqual([true, true, true, false, false]);
    expect((await consumeRateLimit(rule, 'ip-2', db as never)).allowed).toBe(
      true,
    );
  });
});

describe('sessionVersion', () => {
  it('default 0 pada akun baru', async () => {
    const u = await createUser(db);
    const [row] = await db.select().from(users).where(eq(users.id, u.id));
    expect(row?.sessionVersion).toBe(0);
  });
});
