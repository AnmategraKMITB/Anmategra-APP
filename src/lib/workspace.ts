/** Editor organogram: ruang kerja layar penuh tanpa kolom pembatas lebar dan tanpa footer situs. */
export const isOrganogramWorkspace = (pathname: string): boolean =>
  /\/kegiatan\/[^/]+\/organogram\/?$/.test(pathname);

/**
 * Builder form (`/lembaga/forms/[id]`, `/mahasiswa/forms/[id]`): kepala builder
 * selebar layar menempel di bawah navbar, jadi halaman tidak dibungkus kolom.
 * Halaman respons (`.../respons`) tetap halaman berkolom biasa.
 */
export const isFormBuilderWorkspace = (pathname: string): boolean =>
  /^\/(lembaga|mahasiswa)\/forms\/[^/]+\/?$/.test(pathname);

/** Presentasi (`/slides/...`): satu layar penuh tanpa footer situs. */
export const isSlidesPage = (pathname: string): boolean =>
  /^\/slides(\/|$)/.test(pathname);

/**
 * Halaman tampilan (beranda, apresiasi, profil lembaga, dan profil kegiatan)
 * memakai footer bergambar. Halaman lain memakai footer satu baris, termasuk
 * subhalaman kerja pada profil seperti `.../rapor` dan `.../kelola-admin`.
 */
export const isFullFooterPage = (pathname: string): boolean =>
  /^(\/(mahasiswa|lembaga))?(\/profile-(lembaga|kegiatan)\/[^/]+)?\/?$/.test(
    pathname,
  ) || /^\/apresiasi\/?$/.test(pathname);
