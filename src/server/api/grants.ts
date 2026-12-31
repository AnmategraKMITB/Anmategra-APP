/** Penulisan hibah akses yang aman terhadap permintaan serentak. */
import { type SQL, and, eq } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js';
import { accessGrant } from '~/server/db/schema';
import type * as schema from '~/server/db/schema';

type Db = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

export type GrantScope = { lembagaId: string } | { periodId: string };

const scopeWhere = (scope: GrantScope) =>
  'lembagaId' in scope
    ? eq(accessGrant.lembagaId, scope.lembagaId)
    : eq(accessGrant.periodId, scope.periodId);

/**
 * Beri hibah aktif. Satu akun punya paling banyak satu baris per lingkup:
 * sisipan yang kalah cepat menunggu, lalu memperbarui baris pemenangnya.
 * `previousFeatures` null bila sebelumnya tidak ada hibah aktif. Panggil di
 * dalam transaksi.
 */
export async function setGrant(
  tx: Db,
  scope: GrantScope,
  args: {
    userId: string;
    features: string[];
    /** Kosong = biarkan nilai yang ada. */
    propagate?: boolean;
    grantedBy: string;
  },
): Promise<{ grantId: string; previousFeatures: string[] | null }> {
  const { userId, ...given } = args;
  const values = {
    ...given,
    status: 'active' as const,
    revokedAt: null,
    revokedBy: null,
  };
  const [created] = await tx
    .insert(accessGrant)
    .values({ ...scope, userId, ...values })
    .onConflictDoNothing()
    .returning({ id: accessGrant.id });
  if (created) return { grantId: created.id, previousFeatures: null };

  const [existing] = await tx
    .select({
      id: accessGrant.id,
      status: accessGrant.status,
      features: accessGrant.features,
    })
    .from(accessGrant)
    .where(and(scopeWhere(scope), eq(accessGrant.userId, userId)))
    .for('update');
  if (!existing) throw new Error('Hibah akses gagal disimpan.');
  await tx
    .update(accessGrant)
    .set(values)
    .where(eq(accessGrant.id, existing.id));
  return {
    grantId: existing.id,
    previousFeatures: existing.status === 'active' ? existing.features : null,
  };
}

/**
 * Cabut hibah yang masih aktif. Yang sudah dicabut tidak disentuh, sehingga
 * `revoked_*` pencabutan pertama tetap utuh. Mengembalikan false bila tidak ada
 * yang dicabut, supaya pemanggil tidak menulis audit.
 */
export async function revokeActiveGrant(
  tx: Db,
  where: SQL,
  revokedBy: string,
): Promise<boolean> {
  const rows = await tx
    .update(accessGrant)
    .set({ status: 'revoked', revokedAt: new Date(), revokedBy })
    .where(and(where, eq(accessGrant.status, 'active')))
    .returning({ id: accessGrant.id });
  return rows.length > 0;
}

export const grantOf = (scope: GrantScope, userId: string) =>
  and(scopeWhere(scope), eq(accessGrant.userId, userId))!;
