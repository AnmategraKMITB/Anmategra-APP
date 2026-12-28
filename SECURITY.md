# Kebijakan keamanan

## Melaporkan kerentanan
Kirim laporan ke tim Anmategra lewat email kontak resmi di situs, atau buka GitHub Security Advisory privat pada repositori ini. Jangan membuka issue publik untuk kerentanan.

Sertakan: langkah reproduksi, dampak, dan bukti. Kami menanggapi dalam 3 hari kerja.

## Aturan pengujian
Uji hanya terhadap instance staging dan dengan izin tertulis pemilik. Jangan mengakses data pengguna lain, mengganggu layanan, atau memindai produksi tanpa izin.

## Rotasi secret
- `NEXTAUTH_SECRET`: rotasi tiap 6 bulan atau segera bila bocor (semua sesi berakhir).
- Client secret Azure AD/Google: rotasi sebelum kedaluwarsa; minimal dua owner Azure app.
- `SECURITY_CRON_SECRET`, `DEMO_PASSWORD_HASH`: rotasi tiap 6 bulan.
- Akun yang dicurigai: naikkan `anmategra_user.session_version` untuk mencabut sesinya.

Dokumentasi insiden dan runbook: `docs/security/`.
