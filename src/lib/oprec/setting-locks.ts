/**
 * Daftar kunci pengaturan oprec menurut keadaannya, dipakai server untuk
 * menolak dan antarmuka untuk menonaktifkan isian.
 */

export type SettingLockState = {
  applications: number;
  placementState: 'berjalan' | 'masa_banding' | 'final';
};

/** Membentuk isi formulir dan batas pilihan pendaftar. */
const LOCKED_WITH_APPLICANTS = [
  'minChoices',
  'maxChoices',
  'allowRedirect',
] as const;

/** Memengaruhi nilai, penilai, atau keputusan penempatan. */
const LOCKED_AFTER_PLACEMENT = [
  'scoringMode',
  'statusMethod',
  'statusMinScore',
  'scoreSource',
  'weightUmum',
  'minReviewers',
  'assessorMode',
  'headDecides',
  'hasGugur',
  'stagedPlacement',
] as const;

const LOCKED_WHEN_FINAL = ['closerecEnabled'] as const;

/** Alasan pilihan pendaftar terkunci, atau null bila masih bisa diubah. */
export const choiceLockReason = (state: SettingLockState) =>
  state.applications > 0
    ? 'Jumlah pilihan dan izin dialihkan tidak bisa diubah setelah ada yang mendaftar.'
    : null;

/** Alasan aturan penilaian, kriteria, dan tim penilai terkunci. */
export const assessmentLockReason = (
  state: Pick<SettingLockState, 'placementState'>,
) =>
  state.placementState === 'berjalan'
    ? null
    : 'Terkunci sejak masa banding. Kembalikan penempatan ke berjalan untuk mengubahnya.';

/** Alasan jalur closerec terkunci. */
export const closerecLockReason = (
  state: Pick<SettingLockState, 'placementState'>,
) =>
  state.placementState === 'final'
    ? 'Closerec terkunci karena penempatan sudah final.'
    : null;

/**
 * Alasan pertama mengapa `patch` ditolak. Nilai yang sama dengan `current`
 * dianggap tidak berubah, karena halaman Pengaturan bisa mengirim semua isian.
 */
export function settingsPatchProblem(
  current: Readonly<Record<string, unknown>>,
  patch: Readonly<Record<string, unknown>>,
  state: SettingLockState,
): string | null {
  const changes = (keys: readonly string[]) =>
    keys.some((key) => patch[key] !== undefined && patch[key] !== current[key]);
  return (
    (changes(LOCKED_WITH_APPLICANTS) ? choiceLockReason(state) : null) ??
    (changes(LOCKED_AFTER_PLACEMENT) ? assessmentLockReason(state) : null) ??
    (changes(LOCKED_WHEN_FINAL) ? closerecLockReason(state) : null)
  );
}
