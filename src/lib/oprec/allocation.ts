/**
 * Aturan alokasi penempatan oprec, murni tanpa akses basis data.
 *
 * Tahap pilihan diturunkan, bukan disimpan: pilihan ke-n aktif bila semua
 * pilihan sebelumnya ditolak atau berstatus efektif `tidak_lolos`. Begitu satu
 * pilihan diterima, pilihan lain tertutup. Kuota dibaca dari posisi divisi
 * (0 = tanpa batas) dan tidak pernah memblokir; menerima melewati kuota cukup
 * dikonfirmasi.
 */
import { type StatusReason } from './scoring';

export type ChoiceStage = 'aktif' | 'menunggu' | 'tertutup';

export type StageReason =
  | 'siap'
  | 'menunggu_pilihan_sebelumnya'
  | 'ditolak'
  | 'tidak_lolos'
  | 'diterima_di_lain';

export type Decision = 'terima' | 'tolak';

export type StageStatus =
  'lolos' | 'tidak_lolos' | 'belum_lengkap' | 'perlu_ditinjau' | null;

export type StageInput = {
  id: string;
  rank: number | null;
  /** Status efektif pilihan (override aktif sudah diterapkan). */
  status: StageStatus;
  decision: Decision | null;
};

export type StageResult = {
  stage: ChoiceStage;
  reason: StageReason;
};

/** Rank kosong (dialihkan/closerec) diletakkan setelah pilihan bernomor. */
function ordered<T extends StageInput>(choices: readonly T[]): T[] {
  return [...choices].sort((a, b) => {
    if (a.rank === null && b.rank === null) return a.id.localeCompare(b.id);
    if (a.rank === null) return 1;
    if (b.rank === null) return -1;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.id.localeCompare(b.id);
  });
}

/**
 * `staged: false` (S18 "semua pilihan sekaligus"): semua pilihan yang belum
 * ditolak atau gagal langsung aktif, tanpa menunggu pilihan sebelumnya.
 */
export function deriveChoiceStage(
  choices: readonly StageInput[],
  options: { staged?: boolean } = {},
): Map<string, StageResult> {
  const staged = options.staged ?? true;
  const sorted = ordered(choices);
  const result = new Map<string, StageResult>();
  const accepted = sorted.find((choice) => choice.decision === 'terima');

  if (accepted) {
    for (const choice of sorted) {
      result.set(
        choice.id,
        choice.id === accepted.id
          ? { stage: 'aktif', reason: 'siap' }
          : { stage: 'tertutup', reason: 'diterima_di_lain' },
      );
    }
    return result;
  }

  // Belum ada penerimaan: pilihan pertama yang tidak ditolak/tidak lolos aktif
  // (bertahap), atau semuanya yang tidak ditolak/tidak lolos (sekaligus).
  let open = true;
  for (const choice of sorted) {
    const rejected = choice.decision === 'tolak';
    const failed = choice.status === 'tidak_lolos';
    if (open && !rejected && !failed) {
      result.set(choice.id, { stage: 'aktif', reason: 'siap' });
      open = !staged;
    } else if (open) {
      result.set(choice.id, {
        stage: 'tertutup',
        reason: rejected ? 'ditolak' : 'tidak_lolos',
      });
    } else {
      result.set(choice.id, {
        stage: 'menunggu',
        reason: 'menunggu_pilihan_sebelumnya',
      });
    }
  }
  return result;
}

export function acceptedChoiceId(
  choices: readonly StageInput[],
): string | null {
  return choices.find((choice) => choice.decision === 'terima')?.id ?? null;
}

/**
 * Jumlah penerimaan aktif sebuah divisi. Penempatan closerec tidak dihitung
 * ke kuota.
 */
export function acceptedCount(
  decisions: readonly {
    divisionId: string;
    decision: Decision;
    origin: string;
  }[],
  divisionId: string,
): number {
  return decisions.filter(
    (row) =>
      row.divisionId === divisionId &&
      row.decision === 'terima' &&
      row.origin !== 'closerec',
  ).length;
}

/** `null` = tanpa batas (kuota 0). Negatif berarti sudah melewati kuota. */
export function remainingQuota(quota: number, accepted: number): number | null {
  return quota === 0 ? null : quota - accepted;
}

export type AutofillChoice = StageInput & {
  applicationId: string;
  divisionId: string;
  score: number | null;
  /** Alasan hitungan; null bila statusnya diubah manual. */
  statusReason?: StatusReason | null;
};

type Rankable = Pick<AutofillChoice, 'id' | 'rank' | 'score'>;

/** Urutan mengisi kuota: nilai tertinggi, lalu urutan pilihan, lalu id. */
function byPriority(a: Rankable, b: Rankable): number {
  const scoreA = a.score ?? Number.NEGATIVE_INFINITY;
  const scoreB = b.score ?? Number.NEGATIVE_INFINITY;
  if (scoreA !== scoreB) return scoreB - scoreA;
  const rankA = a.rank ?? Number.POSITIVE_INFINITY;
  const rankB = b.rank ?? Number.POSITIVE_INFINITY;
  if (rankA !== rankB) return rankA - rankB;
  return a.id.localeCompare(b.id);
}

export type AutofillDivision = {
  divisionId: string;
  terima: number;
  tolak: number;
  dilewati: number;
  remaining: number | null;
};

export type AutofillPlan = {
  terima: string[];
  tolak: string[];
  dilewati: string[];
  /** Bagian dari `tolak` yang ditolak hanya karena kuota, jadi cadangan. */
  melebihiKuota: string[];
  overQuotaApplied: number;
  perDivision: AutofillDivision[];
};

/**
 * Rencana pengisian keputusan dari status efektif. Hanya mengisi sel aktif yang
 * belum diputuskan: `lolos` menjadi terima, `tidak_lolos` menjadi tolak,
 * sisanya dilewati. Tidak pernah menimpa keputusan yang sudah ada.
 *
 * Bila penerimaan melebihi sisa kuota: `masukkan` menerima semuanya,
 * `tolak` menolak yang melebihi (skor tertinggi didahulukan).
 */
export function planAutofill(input: {
  choices: readonly AutofillChoice[];
  quotaByDivision: ReadonlyMap<string, number>;
  acceptedByDivision: ReadonlyMap<string, number>;
  existing?: ReadonlyMap<string, Decision>;
  overQuota?: 'masukkan' | 'tolak';
  /** Mengikuti `recruitment.stagedPlacement`; bawaan bertahap. */
  staged?: boolean;
}): AutofillPlan {
  const overQuota = input.overQuota ?? 'tolak';
  const existing = input.existing ?? new Map<string, Decision>();

  const byApplication = new Map<string, AutofillChoice[]>();
  for (const choice of input.choices) {
    byApplication.set(choice.applicationId, [
      ...(byApplication.get(choice.applicationId) ?? []),
      choice,
    ]);
  }

  const terima: AutofillChoice[] = [];
  const tolak: AutofillChoice[] = [];
  const dilewati: AutofillChoice[] = [];

  for (const choices of byApplication.values()) {
    const stages = deriveChoiceStage(choices, { staged: input.staged });
    for (const choice of choices) {
      const stage = stages.get(choice.id);
      if (existing.has(choice.id)) {
        dilewati.push(choice);
      } else if (
        choice.status === 'tidak_lolos' &&
        (stage?.stage === 'aktif' || stage?.reason === 'tidak_lolos')
      ) {
        // Pilihan yang sudah gagal ditulis eksplisit sebagai tolak, kecuali
        // pilihan yang tertutup karena ada penerimaan di pilihan lain.
        tolak.push(choice);
      } else if (stage?.stage === 'aktif' && choice.status === 'lolos') {
        terima.push(choice);
      } else {
        dilewati.push(choice);
      }
    }
  }

  let overQuotaApplied = 0;
  const byDivision = new Map<string, AutofillChoice[]>();
  for (const choice of terima) {
    byDivision.set(choice.divisionId, [
      ...(byDivision.get(choice.divisionId) ?? []),
      choice,
    ]);
  }

  for (const [divisionId, candidates] of byDivision) {
    const quota = input.quotaByDivision.get(divisionId) ?? 0;
    const accepted = input.acceptedByDivision.get(divisionId) ?? 0;
    const available =
      quota === 0 ? Number.POSITIVE_INFINITY : Math.max(0, quota - accepted);
    if (candidates.length <= available) continue;

    if (overQuota === 'masukkan') {
      overQuotaApplied += candidates.length - available;
      continue;
    }

    const ranked = [...candidates].sort(byPriority);
    byDivision.set(
      divisionId,
      Number.isFinite(available) ? ranked.slice(0, available) : ranked,
    );
  }

  const divisionOf = new Map(
    input.choices.map((choice) => [choice.id, choice.divisionId]),
  );
  const divisionIds = new Set(input.choices.map((choice) => choice.divisionId));

  const finalTerima = new Set<string>();
  for (const candidates of byDivision.values()) {
    for (const choice of candidates) finalTerima.add(choice.id);
  }

  const terimaIds: string[] = [];
  const tolakIds: string[] = [];
  const melebihiKuota: string[] = [];
  for (const choice of terima) {
    if (finalTerima.has(choice.id)) terimaIds.push(choice.id);
    else {
      tolakIds.push(choice.id);
      melebihiKuota.push(choice.id);
    }
  }
  for (const choice of tolak) {
    tolakIds.push(choice.id);
    if (choice.statusReason === 'di_luar_kuota') melebihiKuota.push(choice.id);
  }
  const dilewatiIds = dilewati.map((choice) => choice.id);

  const countIn = (ids: string[], divisionId: string) =>
    ids.filter((id) => divisionOf.get(id) === divisionId).length;

  const perDivision = [...divisionIds]
    .sort((a, b) => a.localeCompare(b))
    .map((divisionId): AutofillDivision => {
      const quota = input.quotaByDivision.get(divisionId) ?? 0;
      const accepted = input.acceptedByDivision.get(divisionId) ?? 0;
      return {
        divisionId,
        terima: countIn(terimaIds, divisionId),
        tolak: countIn(tolakIds, divisionId),
        dilewati: countIn(dilewatiIds, divisionId),
        remaining: quota === 0 ? null : Math.max(0, quota - accepted),
      };
    });

  return {
    terima: terimaIds,
    tolak: tolakIds,
    dilewati: dilewatiIds,
    melebihiKuota,
    overQuotaApplied,
    perDivision,
  };
}

export type SeatChoice = AutofillChoice & {
  origin: string;
  statusReason: StatusReason | null;
  /** Penanda keputusan; `melebihi_kuota` berarti ditolak karena kuota saja. */
  tag: string | null;
};

export type SeatRefusal =
  | 'bukan_pendaftar'
  | 'sudah_diterima'
  | 'ditolak_pengurus'
  | 'tidak_layak'
  | 'menunggu_pilihan_sebelumnya';

/**
 * Mengapa sebuah pilihan tidak boleh mengisi kursi kosong, atau null bila boleh
 * (ia cadangan divisinya). `siblings` = semua pilihan pendaftar yang sama,
 * termasuk pilihan itu sendiri.
 */
export function seatRefusal(
  choice: SeatChoice,
  siblings: readonly SeatChoice[],
  options: { staged: boolean },
): SeatRefusal | null {
  if (choice.origin !== 'dipilih') return 'bukan_pendaftar';
  if (siblings.some((row) => row.decision === 'terima')) {
    return 'sudah_diterima';
  }
  if (choice.decision === 'tolak' && choice.tag !== 'melebihi_kuota') {
    return 'ditolak_pengurus';
  }
  const lostByRank =
    choice.statusReason === 'di_luar_kuota' ||
    choice.statusReason === 'seri_di_batas';
  const passedButFull =
    choice.status === 'lolos' && choice.decision === 'tolak';
  if (!lostByRank && !passedButFull) return 'tidak_layak';
  if (options.staged) {
    for (const row of ordered(siblings)) {
      if (row.id === choice.id) break;
      if (row.decision !== 'tolak' && row.status !== 'tidak_lolos') {
        return 'menunggu_pilihan_sebelumnya';
      }
    }
  }
  return null;
}

/**
 * Pilihan yang ditolak pengurus tetapi sebenarnya memenuhi syarat cadangan.
 * Termasuk penolakan otomatis sebelum penanda `melebihi_kuota` ada, yang tidak
 * bisa dibedakan dari penolakan orang.
 */
export function canReconsider(
  choice: SeatChoice,
  siblings: readonly SeatChoice[],
  options: { staged: boolean },
): boolean {
  return (
    seatRefusal(choice, siblings, options) === 'ditolak_pengurus' &&
    seatRefusal({ ...choice, tag: 'melebihi_kuota' }, siblings, options) ===
      null
  );
}

export type SeatCandidate = {
  choice: SeatChoice;
  /** Nomor cadangan di divisinya, mulai dari 1. */
  position: number;
  /** Nilainya sama dengan kandidat lain, jadi urutannya bukan pembeda nilai. */
  tied: boolean;
};

export type DivisionSeats = {
  candidates: SeatCandidate[];
  /** Ditolak pengurus, tetapi masih memenuhi syarat; bisa dipertimbangkan lagi. */
  rejected: SeatChoice[];
  /** Pilihan lolos yang aktif dan belum diputuskan; didahulukan dari cadangan. */
  undecided: number;
  /** Belum selesai dinilai, perlu ditinjau, atau menunggu pilihan sebelumnya. */
  notReady: number;
};

/** Cadangan dan sisa pekerjaan tiap divisi, dari semua pilihan satu oprec. */
export function planSeats(
  choices: readonly SeatChoice[],
  options: { staged: boolean },
): Map<string, DivisionSeats> {
  const byApplication = new Map<string, SeatChoice[]>();
  for (const choice of choices) {
    const own = byApplication.get(choice.applicationId);
    if (own) own.push(choice);
    else byApplication.set(choice.applicationId, [choice]);
  }

  const reserves = new Map<string, SeatChoice[]>();
  const result = new Map<string, DivisionSeats>();
  for (const siblings of byApplication.values()) {
    const accepted = siblings.some((row) => row.decision === 'terima');
    const stages = deriveChoiceStage(siblings, options);
    for (const choice of siblings) {
      const seats = result.get(choice.divisionId) ?? {
        candidates: [],
        rejected: [],
        undecided: 0,
        notReady: 0,
      };
      result.set(choice.divisionId, seats);
      if (seatRefusal(choice, siblings, options) === null) {
        const list = reserves.get(choice.divisionId);
        if (list) list.push(choice);
        else reserves.set(choice.divisionId, [choice]);
      } else if (canReconsider(choice, siblings, options)) {
        seats.rejected.push(choice);
      } else if (
        !accepted &&
        choice.origin === 'dipilih' &&
        choice.decision === null &&
        choice.status !== 'tidak_lolos'
      ) {
        const active = stages.get(choice.id)?.stage === 'aktif';
        if (active && choice.status === 'lolos') seats.undecided += 1;
        else seats.notReady += 1;
      }
    }
  }

  for (const seats of result.values()) {
    seats.rejected.sort(byPriority);
  }
  for (const [divisionId, list] of reserves) {
    const scoreCount = new Map<number | null, number>();
    for (const row of list) {
      scoreCount.set(row.score, (scoreCount.get(row.score) ?? 0) + 1);
    }
    // eslint-disable-next-line unicorn/no-array-sort
    const ranked = [...list].sort(byPriority);
    result.get(divisionId)!.candidates = ranked.map((choice, index) => ({
      choice,
      position: index + 1,
      tied: (scoreCount.get(choice.score) ?? 0) > 1,
    }));
  }
  return result;
}
