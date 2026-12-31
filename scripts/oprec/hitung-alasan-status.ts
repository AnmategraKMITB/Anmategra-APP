/**
 * Isi `application_choice.status_reason` untuk oprec manual yang belum final,
 * supaya cadangan dan panel kursi kosong bekerja pada data lama (#588).
 * Dijalankan sekali setelah migrasi 0065; aman diulang.
 *
 *   SKIP_ENV_VALIDATION=1 DATABASE_URL=... bun run oprec:hitung-alasan
 */
import { and, eq, ne } from 'drizzle-orm';
import { recomputeDivisions } from '~/server/api/routers/oprec/recompute';
import { db } from '~/server/db';
import { recruitment } from '~/server/db/schema';

const targets = await db
  .select({ id: recruitment.id, name: recruitment.name })
  .from(recruitment)
  .where(
    and(
      eq(recruitment.placementMethod, 'manual'),
      ne(recruitment.placementState, 'final'),
    ),
  );

for (const target of targets) {
  // Berurutan dan terkunci: penilai mungkin sedang menyimpan nilai.
  // eslint-disable-next-line no-await-in-loop
  const results = await db.transaction(async (tx) => {
    await tx
      .select({ id: recruitment.id })
      .from(recruitment)
      .where(eq(recruitment.id, target.id))
      .for('update');
    return recomputeDivisions(tx, target.id, 'all');
  });
  const reasons = results.filter((row) => row.reason !== null).length;
  console.log(
    `${target.name}: ${results.length} pilihan dihitung, ${reasons} beralasan`,
  );
}
console.log(`Selesai: ${targets.length} oprec.`);
process.exit(0);
