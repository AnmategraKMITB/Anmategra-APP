import { describe, expect, it } from 'vitest';

import { guessRank } from './import-plan';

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
