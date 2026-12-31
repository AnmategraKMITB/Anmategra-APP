import { eq, sql } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js';
import { db } from '~/server/db';
import { alumniPending, mahasiswa, users } from '~/server/db/schema';
import type * as schema from '~/server/db/schema';

import daftarProdi from './db/kode-program-studi.json';

/** Koneksi biasa atau transaksi. */
export type Database = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

/** Jurusan dan angkatan diturunkan dari 8 digit NIM (3 digit prodi + 2 digit tahun). */
export function profileFromNim(nim: number) {
  const digits = String(nim).padStart(8, '0');
  const kodeProdi = parseInt(digits.substring(0, 3));
  const jurusan =
    daftarProdi.find((item) => item.kode === kodeProdi)?.jurusan ?? 'TPB';
  // asumsi cuma ada angkatan 2000-an
  const angkatan = parseInt(digits.substring(3, 5)) + 2000;
  return { jurusan, angkatan };
}

/**
 * Impor wisuda dan pembuatan akun saling mengecek data yang ditulis pihak lain.
 * Impor memegang kunci eksklusif, pembuatan akun kunci bersama, supaya
 * keduanya tidak berjalan bersamaan dan tidak ada NIM yang terlewat.
 */
export async function lockAlumniImport(tx: Database, mode: 'impor' | 'akun') {
  const key = sql`hashtextextended('alumni-import', 0)`;
  await tx.execute(
    mode === 'impor'
      ? sql`SELECT pg_advisory_xact_lock(${key})`
      : sql`SELECT pg_advisory_xact_lock_shared(${key})`,
  );
}

/**
 * Status awal mahasiswa ber-NIM ini: alumni bila NIM-nya sudah ada di CSV
 * wisuda sebelum akunnya dibuat. Baris yang menunggu ikut dihapus, jadi panggil
 * di dalam transaksi yang menulis baris `mahasiswa`.
 */
export async function takeInitialStatus(
  tx: Database,
  nim: number,
): Promise<'aktif' | 'alumni'> {
  await lockAlumniImport(tx, 'akun');
  const pending = await tx
    .delete(alumniPending)
    .where(eq(alumniPending.nim, nim))
    .returning({ id: alumniPending.id });
  return pending.length > 0 ? 'alumni' : 'aktif';
}

/**
 * Pastikan akun ini punya baris `mahasiswa`. Aman dipanggil berulang dan
 * serentak; akun sementara yang sudah ada hanya diperbarui bila NIM-nya
 * ternyata menunggu sebagai alumni.
 */
export async function insertMahasiswa(
  id: string,
  nim: number,
  jurusan: string,
  angkatan: number,
  database: Database = db,
) {
  await database.transaction(async (tx) => {
    const status = await takeInitialStatus(tx, nim);
    const created = await tx
      .insert(mahasiswa)
      .values({ userId: id, nim, jurusan, angkatan, status })
      .onConflictDoNothing()
      .returning({ userId: mahasiswa.userId });
    if (created.length === 0 && status === 'alumni') {
      await tx
        .update(mahasiswa)
        .set({ status })
        .where(eq(mahasiswa.userId, id));
    }
  });
}

/**
 * Akun sementara untuk NIM yang belum pernah login, dipakai saat menambah
 * anggota atau panitia secara manual. Login pertama pemiliknya masuk ke akun
 * yang sama lewat email kanonik NIM.
 */
export async function createTemporaryStudent(
  tx: Database,
  input: { nim: string; name: string },
): Promise<string> {
  const nim = Number(input.nim);
  const [user] = await tx
    .insert(users)
    .values({
      name: input.name,
      email: `${input.nim}@mahasiswa.itb.ac.id`,
      role: 'mahasiswa',
      emailVerified: null,
    })
    .returning({ id: users.id });
  await tx.insert(mahasiswa).values({
    userId: user!.id,
    nim,
    ...profileFromNim(nim),
    status: await takeInitialStatus(tx, nim),
  });
  return user!.id;
}
