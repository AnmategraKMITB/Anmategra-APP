/** Aturan kapan penempatan boleh dipakai; dibagi server dan antarmuka. */

/**
 * Penempatan terkunci sampai pendaftaran ditutup atau ada minimal satu
 * pendaftar (#346). Mengembalikan alasan, atau null bila terbuka.
 */
export const placementLockReason = (
  status: 'draft' | 'open' | 'closed',
  applicantCount: number,
) =>
  status === 'closed' || applicantCount > 0
    ? null
    : 'Terkunci sampai pendaftaran ditutup atau ada minimal satu pendaftar.';
