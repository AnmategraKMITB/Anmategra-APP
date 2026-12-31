# Petunjuk agen

Kode adalah sumber kebenaran. Baca modul pada peta, bukan dokumen panjang.

## Peta baca

| Tugas                | Baca dahulu                                                                           |
| -------------------- | ------------------------------------------------------------------------------------- |
| Hak akses            | `src/server/api/access.ts`; daftar menu "Kelola" di `src/server/api/managed-scope.ts` |
| Perpindahan status   | `src/lib/lifecycle/`, `src/server/api/lifecycle.ts`                                   |
| Oprec                | `src/server/api/routers/oprec/index.ts`, lalu satu berkas terkait                     |
| Form                 | `src/server/api/routers/form/index.ts`, lalu satu berkas terkait                      |
| Organogram           | `src/server/api/routers/organization/index.ts`, lalu satu berkas terkait              |
| Lembaga dan anggota  | `src/server/api/routers/lembaga/index.ts`, lalu satu berkas terkait                   |
| Tabel                | berkas domainnya di `src/server/db/schema/`                                           |
| Kegiatan dan periode | tabel `lembaga_period`, bernama `events` di `src/server/db/schema/kegiatan.ts`        |
| Halaman              | `page.tsx` rutenya, lalu komponen yang dipanggilnya                                   |

## Jangan dibaca, kecuali tugasnya memang di sana

`src/app/prototype`, `src/app/_components/manual/demo`, `drizzle/meta`,
`docs/api/openapi.json`, `oxlint-suppressions.json`

## Aturan yang tidak terlihat dari kode

- Status yang dideklarasikan di `src/lib/lifecycle/` diubah lewat `transition()`.
  Pengecualian dicatat beserta alasannya di `src/server/api/lifecycle-writes.test.ts`.
- `member_count` dan `participant_count` diisi trigger. Jangan ditulis manual.
- Jangan mengimpor `src/app` dari `src/server`.
- Next.js 16 berbeda dari versi lama. Sebelum memakai API-nya, baca
  panduan terkait di `node_modules/next/dist/docs/`.
- Aturan bisnis baru ditulis sebagai fungsi murni: data masuk, hasil keluar.

## Verifikasi

- Selama bekerja: `bun run test <berkas>` dan `bun run check`
- Router tRPC, schema, atau siklus hidup berubah: `bun run docs`, lalu commit hasilnya
- Sebelum push: `bash scripts/ci/checks.sh`
- Tanpa `.env`: awali `bun run check` dan `checks.sh` dengan `SKIP_ENV_VALIDATION=1`
