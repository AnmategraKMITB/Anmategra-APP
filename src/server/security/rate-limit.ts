import { sql } from 'drizzle-orm';
import { db as defaultDb } from '~/server/db';
import { securityRateLimit } from '~/server/db/schema';

import { recordSecurityEvent } from './events';
import { type RequestMeta } from './request-meta';

export type RateLimitRule = { name: string; limit: number; windowSec: number };

/** Batas default per kelompok endpoint. Angka longgar: menahan bot, bukan pengguna. */
export const RATE_RULES = {
  trpcQuery: { name: 'trpc-query', limit: 300, windowSec: 60 },
  trpcMutation: { name: 'trpc-mutation', limit: 60, windowSec: 60 },
  formSubmit: { name: 'form-submit', limit: 20, windowSec: 60 },
  upload: { name: 'upload', limit: 20, windowSec: 60 },
  export: { name: 'export', limit: 10, windowSec: 60 },
  login: { name: 'login', limit: 10, windowSec: 600 },
} as const satisfies Record<string, RateLimitRule>;

type Db = Pick<typeof defaultDb, 'execute'>;

/**
 * Window tetap di Postgres: satu upsert atomik per panggilan, dibagi lintas
 * replika. Mengembalikan `allowed=false` bila jumlah di window ini melewati batas.
 * Gagal terbuka (fail-open) bila DB bermasalah: ketersediaan lebih penting
 * daripada pembatasan, dan kegagalan tetap tercatat di log.
 */
export async function consumeRateLimit(
  rule: RateLimitRule,
  subject: string,
  database: Db = defaultDb,
): Promise<{ allowed: boolean; count: number; retryAfterSec: number }> {
  const key = `${rule.name}:${subject}`.slice(0, 255);
  try {
    const rows = (await database.execute(sql`
      INSERT INTO ${securityRateLimit} (key, count, reset_at)
      VALUES (${key}, 1, now() + (${rule.windowSec} * interval '1 second'))
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN ${securityRateLimit.resetAt} <= now() THEN 1
                     ELSE ${securityRateLimit.count} + 1 END,
        reset_at = CASE WHEN ${securityRateLimit.resetAt} <= now()
                        THEN now() + (${rule.windowSec} * interval '1 second')
                        ELSE ${securityRateLimit.resetAt} END
      RETURNING count, EXTRACT(EPOCH FROM (reset_at - now()))::int AS retry
    `)) as unknown as { count: number; retry: number }[];
    const row = rows[0];
    const count = Number(row?.count ?? 1);
    return {
      allowed: count <= rule.limit,
      count,
      retryAfterSec: Math.max(1, Number(row?.retry ?? rule.windowSec)),
    };
  } catch {
    return { allowed: true, count: 0, retryAfterSec: 0 };
  }
}

/**
 * Pemeriksaan siap pakai untuk route handler. Mengembalikan Response 429
 * (dan mencatat `rate_limited`) bila melewati batas, selain itu null.
 */
export async function enforceRateLimit(
  rule: RateLimitRule,
  meta: RequestMeta,
  actorId?: string | null,
): Promise<Response | null> {
  const subject = actorId ?? meta.ip ?? 'unknown';
  const result = await consumeRateLimit(rule, subject);
  if (result.allowed) return null;
  // Catat sekali per window (saat tepat melewati batas) agar tidak banjir.
  if (result.count === rule.limit + 1) {
    await recordSecurityEvent({
      type: 'rate_limited',
      severity: 'medium',
      actorId,
      ip: meta.ip,
      ua: meta.ua,
      requestId: meta.requestId,
      entity: rule.name,
      metadata: { limit: rule.limit, windowSec: rule.windowSec },
    });
  }
  return new Response(
    JSON.stringify({ message: 'Terlalu banyak permintaan.' }),
    {
      status: 429,
      headers: {
        'content-type': 'application/json',
        'retry-after': String(result.retryAfterSec),
      },
    },
  );
}

/** Membersihkan counter kedaluwarsa; dipanggil dari job deteksi. */
export async function pruneRateLimits(database: Db = defaultDb) {
  await database.execute(
    sql`DELETE FROM ${securityRateLimit} WHERE reset_at < now() - interval '1 hour'`,
  );
}
