import { describe, expect, it } from 'vitest';

import {
  type AutofillChoice,
  type SeatChoice,
  type StageInput,
  acceptedChoiceId,
  acceptedCount,
  deriveChoiceStage,
  planAutofill,
  planSeats,
  remainingQuota,
  seatRefusal,
} from './allocation';

const choice = (
  id: string,
  rank: number | null,
  opts: Partial<StageInput> = {},
): StageInput => ({ id, rank, status: 'lolos', decision: null, ...opts });

const stagesOf = (choices: StageInput[]) =>
  Object.fromEntries(deriveChoiceStage(choices));

describe('deriveChoiceStage', () => {
  it('tanpa keputusan: pilihan pertama aktif, sisanya menunggu', () => {
    expect(
      stagesOf([choice('c3', 3), choice('c1', 1), choice('c2', 2)]),
    ).toEqual({
      c1: { stage: 'aktif', reason: 'siap' },
      c2: { stage: 'menunggu', reason: 'menunggu_pilihan_sebelumnya' },
      c3: { stage: 'menunggu', reason: 'menunggu_pilihan_sebelumnya' },
    });
  });

  it('pilihan yang ditolak menutup diri dan mengaktifkan pilihan berikutnya', () => {
    expect(
      stagesOf([
        choice('c1', 1, { decision: 'tolak' }),
        choice('c2', 2),
        choice('c3', 3),
      ]),
    ).toEqual({
      c1: { stage: 'tertutup', reason: 'ditolak' },
      c2: { stage: 'aktif', reason: 'siap' },
      c3: { stage: 'menunggu', reason: 'menunggu_pilihan_sebelumnya' },
    });
  });

  it('pilihan berstatus tidak lolos dilewati tanpa keputusan', () => {
    expect(
      stagesOf([choice('c1', 1, { status: 'tidak_lolos' }), choice('c2', 2)]),
    ).toEqual({
      c1: { stage: 'tertutup', reason: 'tidak_lolos' },
      c2: { stage: 'aktif', reason: 'siap' },
    });
  });

  it('status yang belum final tidak menutup pilihan', () => {
    expect(
      stagesOf([choice('c1', 1, { status: 'belum_lengkap' }), choice('c2', 2)]),
    ).toEqual({
      c1: { stage: 'aktif', reason: 'siap' },
      c2: { stage: 'menunggu', reason: 'menunggu_pilihan_sebelumnya' },
    });
  });

  it('penerimaan di satu pilihan menutup semua pilihan lain', () => {
    expect(
      stagesOf([
        choice('c1', 1),
        choice('c2', 2, { decision: 'terima' }),
        choice('c3', 3),
      ]),
    ).toEqual({
      c1: { stage: 'tertutup', reason: 'diterima_di_lain' },
      c2: { stage: 'aktif', reason: 'siap' },
      c3: { stage: 'tertutup', reason: 'diterima_di_lain' },
    });
  });

  it('pilihan tanpa rank (dialihkan) diproses setelah pilihan bernomor', () => {
    expect(
      stagesOf([choice('x', null), choice('c1', 1, { decision: 'tolak' })]),
    ).toEqual({
      c1: { stage: 'tertutup', reason: 'ditolak' },
      x: { stage: 'aktif', reason: 'siap' },
    });
  });

  it('semua pilihan ditolak berarti tidak ada yang aktif', () => {
    const stages = stagesOf([
      choice('c1', 1, { decision: 'tolak' }),
      choice('c2', 2, { status: 'tidak_lolos' }),
    ]);
    expect(Object.values(stages).every((s) => s.stage === 'tertutup')).toBe(
      true,
    );
  });
});

describe('bantuan kuota', () => {
  it('acceptedChoiceId mengembalikan pilihan yang diterima', () => {
    expect(
      acceptedChoiceId([
        choice('a', 1),
        choice('b', 2, { decision: 'terima' }),
      ]),
    ).toBe('b');
    expect(
      acceptedChoiceId([choice('a', 1, { decision: 'tolak' })]),
    ).toBeNull();
  });

  it('acceptedCount tidak menghitung closerec ke kuota', () => {
    const rows = [
      { divisionId: 'A', decision: 'terima' as const, origin: 'dipilih' },
      { divisionId: 'A', decision: 'terima' as const, origin: 'closerec' },
      { divisionId: 'A', decision: 'tolak' as const, origin: 'dipilih' },
      { divisionId: 'B', decision: 'terima' as const, origin: 'dipilih' },
    ];
    expect(acceptedCount(rows, 'A')).toBe(1);
  });

  it('remainingQuota: 0 berarti tanpa batas, negatif berarti melewati kuota', () => {
    expect(remainingQuota(0, 5)).toBeNull();
    expect(remainingQuota(3, 1)).toBe(2);
    expect(remainingQuota(2, 3)).toBe(-1);
  });
});

describe('planAutofill', () => {
  const pick = (
    id: string,
    applicationId: string,
    divisionId: string,
    rank: number | null,
    opts: Partial<AutofillChoice> = {},
  ): AutofillChoice => ({
    id,
    applicationId,
    divisionId,
    rank,
    status: 'lolos',
    decision: null,
    score: null,
    ...opts,
  });
  const sorted = (ids: string[]) => [...ids].sort();

  it('lolos menjadi terima, tidak lolos menjadi tolak, sisanya dilewati', () => {
    const plan = planAutofill({
      choices: [
        pick('a1A', 'app1', 'A', 1),
        pick('a2A', 'app2', 'A', 1, { status: 'tidak_lolos' }),
        pick('a2B', 'app2', 'B', 2),
        pick('a3A', 'app3', 'A', 1, { status: 'belum_lengkap' }),
      ],
      quotaByDivision: new Map([
        ['A', 2],
        ['B', 0],
      ]),
      acceptedByDivision: new Map(),
    });
    expect(sorted(plan.terima)).toEqual(['a1A', 'a2B']);
    expect(plan.tolak).toEqual(['a2A']);
    expect(plan.dilewati).toEqual(['a3A']);
    expect(plan.overQuotaApplied).toBe(0);
    expect(plan.perDivision).toEqual([
      { divisionId: 'A', terima: 1, tolak: 1, dilewati: 1, remaining: 2 },
      { divisionId: 'B', terima: 1, tolak: 0, dilewati: 0, remaining: null },
    ]);
  });

  it('keputusan yang sudah ada tidak ditimpa', () => {
    const plan = planAutofill({
      choices: [
        pick('b1A', 'app1', 'A', 1, { decision: 'terima' }),
        pick('b1B', 'app1', 'B', 2, { status: 'tidak_lolos' }),
      ],
      quotaByDivision: new Map([['A', 2]]),
      acceptedByDivision: new Map([['A', 1]]),
      existing: new Map([['b1A', 'terima']]),
    });
    expect(plan.terima).toEqual([]);
    // Pilihan yang tertutup karena diterima di tempat lain tidak ditulis sebagai tolak.
    expect(plan.tolak).toEqual([]);
    expect(sorted(plan.dilewati)).toEqual(['b1A', 'b1B']);
  });

  it('melebihi kuota: yang skornya terendah ditolak', () => {
    const plan = planAutofill({
      choices: [
        pick('c1', 'app1', 'A', 1, { score: 70 }),
        pick('c2', 'app2', 'A', 1, { score: 90 }),
      ],
      quotaByDivision: new Map([['A', 2]]),
      acceptedByDivision: new Map([['A', 1]]),
    });
    expect(plan.terima).toEqual(['c2']);
    expect(plan.tolak).toEqual(['c1']);
    expect(plan.perDivision[0]).toMatchObject({
      terima: 1,
      tolak: 1,
      remaining: 1,
    });
  });

  it('melebihi kuota dengan "masukkan" menerima semuanya dan mencatat kelebihannya', () => {
    const plan = planAutofill({
      choices: [
        pick('c1', 'app1', 'A', 1, { score: 70 }),
        pick('c2', 'app2', 'A', 1, { score: 90 }),
      ],
      quotaByDivision: new Map([['A', 2]]),
      acceptedByDivision: new Map([['A', 1]]),
      overQuota: 'masukkan',
    });
    expect(sorted(plan.terima)).toEqual(['c1', 'c2']);
    expect(plan.overQuotaApplied).toBe(1);
  });

  it('skor sama di batas kuota: rank yang lebih tinggi didahulukan', () => {
    const plan = planAutofill({
      choices: [
        pick('z1', 'app1', 'A', 1, { score: 80 }),
        pick('x2', 'app2', 'B', 1, { decision: 'tolak' }),
        pick('a2', 'app2', 'A', 2, { score: 80 }),
      ],
      quotaByDivision: new Map([['A', 1]]),
      acceptedByDivision: new Map(),
      existing: new Map([['x2', 'tolak']]),
    });
    expect(plan.terima).toEqual(['z1']);
    expect(plan.tolak).toEqual(['a2']);
  });

  it('kuota 0 tidak membatasi penerimaan', () => {
    const plan = planAutofill({
      choices: [
        pick('d1', 'app1', 'A', 1),
        pick('d2', 'app2', 'A', 1),
        pick('d3', 'app3', 'A', 1),
      ],
      quotaByDivision: new Map([['A', 0]]),
      acceptedByDivision: new Map([['A', 10]]),
    });
    expect(sorted(plan.terima)).toEqual(['d1', 'd2', 'd3']);
    expect(plan.perDivision[0]?.remaining).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// S18: bertahap vs sekaligus
// ---------------------------------------------------------------------------

const choices = (over: Partial<StageInput>[] = []): StageInput[] =>
  [1, 2, 3].map((rank, i) => ({
    id: `c${rank}`,
    rank,
    status: 'lolos' as const,
    decision: null,
    ...over[i],
  }));

const stages = (
  list: StageInput[],
  options?: Parameters<typeof deriveChoiceStage>[1],
) =>
  Object.fromEntries(
    [...deriveChoiceStage(list, options)].map(([id, r]) => [id, r.stage]),
  );

describe('deriveChoiceStage (S18)', () => {
  it('bertahap: hanya pilihan pertama yang aktif, sisanya menunggu', () => {
    expect(stages(choices())).toEqual({
      c1: 'aktif',
      c2: 'menunggu',
      c3: 'menunggu',
    });
  });

  it('bertahap: pilihan bergeser setelah ditolak', () => {
    expect(stages(choices([{ decision: 'tolak' }]))).toEqual({
      c1: 'tertutup',
      c2: 'aktif',
      c3: 'menunggu',
    });
  });

  it('sekaligus: semua pilihan yang belum gagal langsung aktif', () => {
    expect(stages(choices(), { staged: false })).toEqual({
      c1: 'aktif',
      c2: 'aktif',
      c3: 'aktif',
    });
  });

  it('sekaligus: pilihan yang ditolak atau tidak lolos tertutup', () => {
    expect(
      stages(choices([{ decision: 'tolak' }, { status: 'tidak_lolos' }]), {
        staged: false,
      }),
    ).toEqual({ c1: 'tertutup', c2: 'tertutup', c3: 'aktif' });
  });

  it('sekaligus: satu penerimaan menutup pilihan lain', () => {
    expect(
      stages(choices([{}, { decision: 'terima' }]), { staged: false }),
    ).toEqual({ c1: 'tertutup', c2: 'aktif', c3: 'tertutup' });
  });
});

const seat = (id: string, opts: Partial<SeatChoice> = {}): SeatChoice => ({
  id,
  applicationId: id,
  divisionId: 'M',
  rank: 1,
  origin: 'dipilih',
  status: 'tidak_lolos',
  statusReason: 'di_luar_kuota',
  score: 70,
  decision: null,
  tag: null,
  ...opts,
});

describe('kursi kosong (#588)', () => {
  const staged = { staged: true };
  const refusalOf = (row: SeatChoice) => seatRefusal(row, [row], staged);

  it('kalah peringkat dan seri di batas boleh mengisi kursi', () => {
    expect(refusalOf(seat('a'))).toBeNull();
    expect(
      refusalOf(
        seat('b', { status: 'perlu_ditinjau', statusReason: 'seri_di_batas' }),
      ),
    ).toBeNull();
    expect(
      refusalOf(seat('c', { decision: 'tolak', tag: 'melebihi_kuota' })),
    ).toBeNull();
    expect(
      refusalOf(
        seat('d', {
          status: 'lolos',
          statusReason: null,
          decision: 'tolak',
          tag: 'melebihi_kuota',
        }),
      ),
    ).toBeNull();
  });

  it('yang tidak layak, ditolak orang, atau tanpa alasan ditolak', () => {
    expect(refusalOf(seat('a', { statusReason: 'gugur', score: 99 }))).toBe(
      'tidak_layak',
    );
    expect(refusalOf(seat('b', { statusReason: 'nilai_minimum' }))).toBe(
      'tidak_layak',
    );
    expect(refusalOf(seat('c', { statusReason: null }))).toBe('tidak_layak');
    expect(refusalOf(seat('d', { decision: 'tolak' }))).toBe(
      'ditolak_pengurus',
    );
    expect(refusalOf(seat('e', { origin: 'closerec' }))).toBe(
      'bukan_pendaftar',
    );
    expect(refusalOf(seat('f', { decision: 'terima' }))).toBe('sudah_diterima');
  });

  it('urutannya nilai, lalu urutan pilihan, lalu id; nilai sama ditandai seri', () => {
    const plan = planSeats(
      [
        seat('z', { score: 80, rank: 1 }),
        seat('b', { score: 80, rank: 2 }),
        seat('a', { score: 80, rank: 2 }),
        seat('top', { score: 90, rank: 3 }),
      ],
      { staged: false },
    );
    expect(
      plan
        .get('M')!
        .candidates.map((row) => [row.choice.id, row.position, row.tied]),
    ).toEqual([
      ['top', 1, false],
      ['z', 2, true],
      ['a', 3, true],
      ['b', 4, true],
    ]);
  });

  it('yang ditolak tetapi masih layak bisa dipertimbangkan lagi', () => {
    const plan = planSeats(
      [
        seat('a', { decision: 'tolak', score: 70 }),
        seat('b', { decision: 'tolak', score: 80 }),
        seat('c', { decision: 'tolak', statusReason: 'gugur' }),
        seat('d', { decision: 'tolak', statusReason: 'nilai_minimum' }),
        seat('e', { decision: 'tolak', tag: 'melebihi_kuota' }),
      ],
      staged,
    ).get('M')!;
    expect(plan.rejected.map((row) => row.id)).toEqual(['b', 'a']);
    expect(plan.candidates.map((row) => row.choice.id)).toEqual(['e']);
  });

  it('pilihan lolos yang aktif dan yang belum siap dihitung terpisah', () => {
    const plan = planSeats(
      [
        seat('a', { status: 'lolos', statusReason: null }),
        seat('b', { status: 'belum_lengkap', statusReason: null }),
        seat('c', { status: 'perlu_ditinjau', statusReason: null }),
        seat('d', { statusReason: 'gugur' }),
      ],
      staged,
    );
    expect(plan.get('M')).toEqual({
      candidates: [],
      rejected: [],
      undecided: 1,
      notReady: 2,
    });
  });
});
