// Pengurus Anmategra per tahun. Foto diisi path di `public/`.
export type Orang = {
  nama: string;
  jurusan?: string;
  angkatan?: number;
  jabatan: string;
  foto?: string;
};
export type Divisi = { nama: string; pimpinan: Orang[]; staf: Orang[] };
export type Kepengurusan = { tahun: string; divisi: Divisi[] };

export const KEPENGURUSAN: Kepengurusan[] = [
  {
    tahun: '2026/2027',
    divisi: [
      {
        nama: 'Kementerian Anmategra',
        pimpinan: [
          { nama: 'Z. Nayaka Athadiansyah', jabatan: 'Narahubung' },
          { nama: 'Narendra Dharma Wistara M.', jabatan: 'Narahubung' },
        ],
        staf: [],
      },
    ],
  },
  {
    tahun: '2025/2026',
    divisi: [
      {
        nama: 'Frontend',
        pimpinan: [
          {
            nama: 'Bertha Soliany Frandi',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Ketua',
          },
          {
            nama: 'Aria Judhistira',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Wakil',
          },
        ],
        staf: [
          {
            nama: 'Muhammad Aufar Rizqi Kusuma',
            jurusan: 'Teknik Informatika',
            angkatan: 2024,
            jabatan: 'Staf',
          },
          {
            nama: 'Junior Natra Situmorang',
            jurusan: 'Teknik Informatika',
            angkatan: 2024,
            jabatan: 'Staf',
          },
          {
            nama: 'Reynard Nathanael',
            jurusan: 'Teknik Informatika',
            angkatan: 2024,
            jabatan: 'Staf',
          },
          {
            nama: 'Samantha Laqueenna Ginting',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Bryan Ho',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Ahsan Malik Al Farisi',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Valentino Daniel Kusumo',
            jurusan: 'Teknik Informatika',
            angkatan: 2024,
            jabatan: 'Staf',
          },
          {
            nama: 'Rafen Max Alessandro',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
        ],
      },
      {
        nama: 'Backend',
        pimpinan: [
          {
            nama: 'Michael Alexander Angkawijaya',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Ketua',
          },
        ],
        staf: [
          {
            nama: 'Derick Amadeus Budiono',
            jurusan: 'Sistem dan Teknologi Informasi',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Aloisius Adrian Stevan Gunawan',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Rafif Farras',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Natanael I Manurung',
            jurusan: 'Teknik Informatika',
            angkatan: 2024,
            jabatan: 'Staf',
          },
          {
            nama: 'Michael James Liman',
            jurusan: 'Teknik Informatika',
            angkatan: 2024,
            jabatan: 'Staf',
          },
        ],
      },
      {
        nama: 'UI/UX',
        pimpinan: [
          {
            nama: 'Naila Selvira Budiana',
            jurusan: 'Sistem dan Teknologi Informasi',
            angkatan: 2023,
            jabatan: 'Ketua',
          },
          {
            nama: 'Fhatika Adhalisman Ryanjani',
            jurusan: 'Sistem dan Teknologi Informasi',
            angkatan: 2023,
            jabatan: 'Wakil',
          },
        ],
        staf: [
          {
            nama: 'Mayla Yaffa Ludmilla',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Vincentia Belinda Sumartoyo',
            jurusan: 'Sistem dan Teknologi Informasi',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Vincent',
            jurusan: 'Teknik Fisika',
            angkatan: 2024,
            jabatan: 'Staf',
          },
          {
            nama: 'Azwa Aliyah Zaki',
            jurusan: 'Fisika',
            angkatan: 2022,
            jabatan: 'Staf',
          },
          {
            nama: 'Natalia Desiany Nursimin',
            jurusan: 'Teknik Informatika',
            angkatan: 2023,
            jabatan: 'Staf',
          },
        ],
      },
      {
        nama: 'Marketing',
        pimpinan: [
          {
            nama: 'Kenlyn Tesalonika Winata',
            jurusan: 'Sistem dan Teknologi Informasi',
            angkatan: 2023,
            jabatan: 'Ketua',
          },
        ],
        staf: [
          {
            nama: 'Mochamad Indra Rahmadani',
            jurusan: 'FTSL',
            angkatan: 2025,
            jabatan: 'Staf',
          },
          {
            nama: 'Laras Hati Mahendra',
            jurusan: 'Sistem dan Teknologi Informasi',
            angkatan: 2023,
            jabatan: 'Staf',
          },
          {
            nama: 'Anisa Aulia Alhaqi',
            jurusan: 'Sistem dan Teknologi Informasi',
            angkatan: 2024,
            jabatan: 'Staf',
          },
        ],
      },
    ],
  },
];
