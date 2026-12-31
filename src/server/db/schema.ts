/**
 * Pintu masuk skema basis data. Tabelnya ada di `schema/`, satu berkas per
 * domain; kode lain tetap mengimpor dari `~/server/db/schema`.
 */
export { createTable } from './schema/dasar';
export * from './schema/akun';
export * from './schema/lembaga';
export * from './schema/kegiatan';
export * from './schema/organogram';
export * from './schema/rapor';
export * from './schema/form';
export * from './schema/oprec';
export * from './schema/oprec-penilaian';
export * from './schema/oprec-penempatan';
