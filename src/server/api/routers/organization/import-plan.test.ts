import { describe, expect, it } from 'vitest';

import {
  applyDecisions,
  assessorsOf,
  guessRank,
  planImport,
  sameAssessors,
} from './import-plan';

describe('guessRank (L-07)', () => {
  it.each([
    'Wakil Ketua',
    'Deputy',
    'Vice President',
    'Wk. Ketua',
    'Waketum',
    'Waketua',
    'Wakadiv Acara',
    'Wakabid',
    'Wakadep',
  ])('%s adalah wakil', (title) => {
    expect(guessRank(title)).toBe('vice');
  });

  it.each([
    'Ketua Umum',
    'Kepala Divisi',
    'Head of Media',
    'Direktur',
    'Presiden',
    'Kadep',
    'Ketum',
    'Kadiv Acara',
    'KABID',
    'Kabiro',
    'Kadept',
    'Kahim',
  ])('%s adalah ketua', (title) => {
    expect(guessRank(title)).toBe('head');
  });

  it.each([
    'Koordinator Lapangan',
    'Coordinator',
    'Korlap',
    'Koor Acara',
    'Korbid',
    'Kordiv',
  ])('%s adalah koordinator', (title) => {
    expect(guessRank(title)).toBe('coordinator');
  });

  it.each(['Sekretaris', 'Bendahara Umum', 'Staf Ahli', 'Anggota', ''])(
    '"%s" tetap staf',
    (title) => {
      expect(guessRank(title)).toBe('staff');
    },
  );
});

describe('assessorsOf', () => {
  const plan = planImport([
    { userId: 'kadiv', division: 'Acara', position: 'Kadiv' },
    { userId: 'staf', division: 'Acara', position: 'Staf' },
    { userId: 'sekre', division: 'BPH', position: 'Sekretaris' },
    { userId: 'ketum', division: 'BPH', position: 'Ketum' },
  ]);
  const aboveStaff = ['head', 'vice', 'coordinator'];
  const decide = (changes: Record<string, object> = {}) =>
    applyDecisions(plan, {
      units: plan.units.map((u) => ({ key: u.key, name: u.name })),
      positions: plan.positions.map((p) =>
        Object.assign({}, p, changes[p.title]),
      ),
    });

  it('memuat pemegang jabatan di atas Staf beserta bagiannya', () => {
    expect(
      assessorsOf(decide(), aboveStaff).map((row) => [
        row.userId,
        row.title,
        row.unitName,
      ]),
    ).toEqual([
      ['kadiv', 'Kadiv', 'Acara'],
      ['ketum', 'Ketum', 'BPH'],
    ]);
  });

  it('mengikuti rank yang diubah dan jabatan yang dilewati', () => {
    const final = decide({
      Kadiv: { rank: 'staff' },
      Ketum: { skip: true },
      Sekretaris: { rank: 'vice' },
    });
    expect(assessorsOf(final, aboveStaff).map((row) => row.userId)).toEqual([
      'sekre',
    ]);
  });

  it('sameAssessors mengabaikan urutan, tetapi tidak selisih', () => {
    const list = assessorsOf(decide(), aboveStaff);
    expect(sameAssessors(list, [list[1]!, list[0]!])).toBe(true);
    expect(sameAssessors(list, list.slice(1))).toBe(false);
    expect(sameAssessors([], [])).toBe(true);
  });
});
