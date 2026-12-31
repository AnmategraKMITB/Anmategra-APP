---
title: Penempatan
order: 6
description: Memutuskan penerimaan per divisi, masa banding, closerec, dan penetapan final.
---

# Penempatan

Bagian **Penempatan** adalah tempat keputusan dibuat: siapa diterima di divisi
mana. Di sini Anda juga memantau kuota, menangani banding, dan menetapkan
penempatan menjadi final.

## Contoh kasus

**Divisi Acara punya kuota 2, tetapi ada tiga pendaftar yang layak.** Terima dua
teratas lebih dulu. Jika ketua divisi tetap ingin menerima yang ketiga,
Anmategra meminta konfirmasi karena kuota sudah terisi, lalu mencatat penerimaan
itu sebagai di atas kuota untuk ditinjau.

**Seorang pendaftar ditolak di pilihan pertamanya, lalu divisi itu berubah
pikiran.** Masuk ke masa banding, lalu gunakan **Terima lewat banding** dan
tuliskan alasannya.

## Coba di sini

::demo[oprec-penempatan]

## Memutuskan pendaftar

1. Buka oprec, lalu pilih bagian **Penempatan**.
2. Pilih **Divisi**.
3. Periksa **Skor & status** dan urutan **Pilihan** tiap pendaftar.
4. Klik **Terima** atau **Tolak** pada kolom **Tindakan**.

Kolom **Keputusan** berubah menjadi **Diterima** atau **Ditolak**. Pendaftar
yang belum diputuskan berstatus **Menunggu**. Pendaftar yang diterima langsung
menempati jabatan tujuan di organogram.

### Mengisi keputusan dari penilaian

Agar tidak memutuskan satu per satu:

1. Klik **Isi dari penilaian**.
2. Periksa pratinjau: berapa yang akan diterima, ditolak, dan dilewati di tiap
   divisi, serta sisa kuotanya.
3. Jika ada yang melebihi kuota, pilih **Tolak yang melebihi kuota** atau
   **Tetap masukkan semuanya**.
4. Klik **Terapkan**.

Hanya pendaftar yang belum diputuskan yang diisi. Keputusan yang sudah ada tidak
ditimpa.

Kolom **Tetap kosong** pada pratinjau menunjukkan kursi yang masih kosong setelah
keputusan diterapkan.

### Mengisi kursi yang masih kosong

Pada metode **Manual**, panel kursi kosong muncul di divisi yang kuotanya belum
terisi. Panel ini menampilkan jumlah orang yang masih kurang dan kandidat
berikutnya, dari nilai tertinggi.

1. Putuskan dulu semua pilihan yang **Lolos**. Kandidat muncul setelahnya.
2. Klik **Terima** pada kandidat yang disarankan, atau **Lihat kandidat lain**
   untuk memilih orang lain.

Kandidat adalah pendaftar yang layak tetapi kalah peringkat, dan belum diterima
di divisi mana pun. Mereka berlabel **Cadangan** beserta nomor urutnya. Nilai
yang sama ditandai **seri**. Label **Tidak lolos** hanya dipakai untuk yang gugur
atau di bawah nilai minimum, dan mereka tidak disarankan. Begitu pula pendaftar
yang sudah Anda tolak sendiri.

Pendaftar yang pernah ditolak tetapi masih memenuhi syarat tampil di bagian
**Pernah ditolak**. Klik **Pertimbangkan lagi** untuk menjadikannya kandidat.

Panel ini tetap tersedia selama masa banding dan tidak bisa melewati kuota.
Pendaftar tidak diberi tahu bahwa ia cadangan. Bila hasil sementara sudah
tayang, penerimaan dari panel langsung terlihat oleh pendaftar.

### Jika kuota sudah terisi

Saat Anda menerima pendaftar di divisi yang kuotanya penuh, dialog **Kuota
divisi sudah terisi** muncul. Klik **Tetap terima** untuk melanjutkan.
Penerimaan di atas kuota tercatat dan ditandai untuk ditinjau.

### Penempatan bertahap

Jika oprec diatur bertahap per pilihan, pilihan 1 diproses lebih dulu. Pilihan 2
dan 3 seorang pendaftar berstatus **menunggu pilihan sebelumnya** sampai
pilihan di atasnya diputuskan. Pendaftar yang sudah diterima di satu divisi
ditandai **sudah diterima di pilihan lain** pada divisi berikutnya.

### Jika memakai metode prioritas

Pada metode **Prioritas**, keputusan terima atau tolak tidak dibuat di sini
selama penempatan **Berjalan**. Tiap divisi mengurutkan pendaftar di bagian
**Prioritas**, lalu pengelola menerapkan penempatan dari sana.

- Bagian **Penempatan** terkunci bagi ketua divisi sampai masa banding.
- Pengelola masih bisa membuka **Penempatan**, tetapi hanya untuk **Closerec**
  dan **Visibilitas antar divisi**.
- Tombol **Masuk masa banding** ada di bagian **Prioritas**. Setelah masa
  banding dimulai, **Penempatan** terbuka seperti biasa untuk banding,
  permintaan pindah, dan penetapan final.

## Keadaan penempatan

Penempatan bergerak melalui tiga keadaan:

| Keadaan          | Yang bisa dilakukan                                                                 |
| ---------------- | ----------------------------------------------------------------------------------- |
| **Berjalan**     | Keputusan masih bebas diubah.                                                       |
| **Masa banding** | Pendaftar yang ditolak bisa diterima lewat banding, dan divisi bisa meminta pindah. |
| **Final**        | Semua perubahan dikunci.                                                            |

1. Tutup pendaftaran, lalu klik **Masuk masa banding** setelah keputusan awal
   selesai.
2. Tangani banding dan permintaan pindah.
3. Klik **Tetapkan final**, lalu **Lanjutkan**.

Bila masih ada kursi kosong, dialognya menyebut divisi yang kekurangan orang. Anda
tetap dapat melanjutkan.

Anda dapat **Kembali ke berjalan** dari masa banding. Permintaan pindah yang
masih terbuka akan dibatalkan.

### Menerima lewat banding

1. Saat **Masa banding**, cari pendaftar yang berstatus **Ditolak**.
2. Klik **Terima lewat banding**.
3. Isi **Alasan**, lalu klik **Terima**.

### Meminta atau memindahkan pendaftar

Pendaftar yang sudah diterima di satu divisi dapat dipindahkan ke divisi lain.

- Pengelola oprec memakai **Pindahkan** dan memilih **Divisi tujuan**.
- Ketua divisi memakai **Kirim permintaan**. Permintaan muncul di kotak masuk
  divisi tujuan pada panel **Permintaan pindah**, lalu disetujui atau ditolak di
  sana.

Semua permintaan pindah harus selesai sebelum penempatan ditetapkan final. Bila
masih ada, pilih **Batalkan semua** atau **Setujui semua**.

## Closerec

Closerec menambahkan orang langsung ke divisi tanpa lewat pendaftaran. Jalur ini
hanya ada jika diaktifkan saat setup.

1. Buka panel **Closerec**, lalu klik **Tambah closerec**.
2. Isi **Email atau NIM** dan pilih divisi.
3. Tambahkan **Catatan** bila perlu, lalu klik **Tambah**.

Penempatan closerec tidak dihitung ke kuota. Gunakan **Cabut closerec** untuk
melepas orang itu dari divisinya.

## Visibilitas antar divisi

Pada panel **Visibilitas antar divisi**, pengelola mengatur apakah ketua divisi
boleh melihat nama yang sudah diterima divisi lain. Bawaan berlaku untuk semua
pasangan divisi, dan Anda dapat menambah **pengecualian per pasangan**. Ketua
divisi hanya bisa melihat nama, tanpa mengubah apa pun.

## Menyusun urutan prioritas lewat spreadsheet

Pada metode **Prioritas**, urutan ratusan pendaftar bisa disusun di Excel
atau Google Sheets.

1. Di bagian **Prioritas**, pilih divisinya lalu klik **Unduh templat**.
   Templat berisi satu baris per kandidat divisi itu, beserta urutan dan
   keterangan yang sudah tersimpan serta kolom **Jawaban** dari formulir.
   Tautan **Semua divisi (tanpa jawaban)** mengunduh semua divisi yang boleh
   Anda susun sekaligus. Lembar **Petunjuk** memuat kuota tiap divisi.
2. Isi kolom **Urutan**: 1 berarti paling diinginkan divisi itu. Kosongkan
   untuk pendaftar yang tidak diambil. Kolom **Keterangan** boleh diisi.
3. Jangan ubah kolom **Divisi** dan **ID**. Baris boleh disortir atau difilter.
4. Simpan sebagai .xlsx atau .csv, lalu klik **Impor urutan** dan pilih file.
5. Periksa pratinjau. Jika ada masalah (urutan dobel, ID salah, divisi tidak
   dikenal), perbaiki di file lalu unggah lagi. Klik **Terapkan** bila sudah
   benar.

Divisi yang ada di file diganti seluruh urutannya. Divisi yang tidak ada di
file tidak berubah. Daftar yang sudah dikunci harus dibuka dulu. Jika daftar
diubah orang lain setelah pratinjau, ulangi pratinjau.

## Menawarkan tempat ke pendaftar yang belum dapat divisi

Gunakan ini bila sebuah divisi masih kurang orang setelah penempatan
diterapkan, sementara tidak ada lagi kandidat tersisa di daftar urutannya.

1. Di bagian **Prioritas**, buka panel **Tawaran tempat**.
2. Pilih **Divisi tawaran** dan **Batas waktu**, lalu klik **Buka tawaran**.
3. Pendaftar yang belum diterima di divisi mana pun mendapat pemberitahuan di
   Inbox (sekali per oprec) dan tombol **Saya bersedia** di halaman
   pendaftarannya.
4. Yang bersedia otomatis ditambahkan di akhir urutan divisi itu.
5. Setelah batas waktu, klik **Pratinjau penempatan**, lalu **Terapkan**.

Bersedia tidak menjamin tempat: kuota dan urutan divisi tetap berlaku. Tawaran
bisa ditutup lebih awal dengan **Tutup sekarang**, atau diperpanjang dengan
**Perpanjang tawaran**. Tawaran hanya bisa dipakai pada metode **Prioritas**,
selama penempatan **Berjalan**, dan bila oprec mengizinkan pendaftar
**bersedia dipindahkan**.

> [!TIP]
> Buka tawaran setelah divisi lain yang masih kurang terisi dari pendaftar yang
> memilihnya. Dengan begitu, pendaftar yang masih bisa masuk ke pilihannya
> sendiri tidak diberi tahu bahwa mereka belum dapat tempat.

## Riwayat tindakan

Setiap baris pendaftar memiliki **Riwayat tindakan** yang mencatat siapa
memutuskan apa dan kapan, termasuk banding, pemindahan, dan closerec.

> [!WARNING]
> Setelah **Final**, keputusan tidak bisa diubah dari halaman ini. Periksa
> kuota dan permintaan pindah sebelum menetapkannya.

Lanjutkan ke [Hasil dan rilis](/manual/oprec/hasil).
