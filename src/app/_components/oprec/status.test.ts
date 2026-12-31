import { describe, expect, it } from 'vitest';

import {
  canOpenRegistration,
  priorityPlacementLockReason,
  waveDeadline,
  waveTitle,
} from './status';

describe('canOpenRegistration (H-02)', () => {
  it('hanya untuk oprec Draf', () => {
    expect(canOpenRegistration('draft')).toBe(true);
    expect(canOpenRegistration('open')).toBe(false);
    expect(canOpenRegistration('closed')).toBe(false);
  });
});

describe('waveTitle (L-01)', () => {
  it('tidak menggandakan kata Gelombang', () => {
    expect(waveTitle('1')).toBe('Gelombang 1');
    expect(waveTitle('Gelombang 1')).toBe('Gelombang 1');
    expect(waveTitle(' gelombang 3.1 ')).toBe('Gelombang 3.1');
  });

  it('halaman isi form juga tidak menggandakannya', () => {
    const endsAt = new Date('2027-01-10T16:59:00Z');
    for (const label of ['1', 'Gelombang 1']) {
      const text = waveDeadline({ label, endsAt });
      expect(text).toMatch(/^Gelombang 1, berakhir 10 Januari 2027.*WIB\.$/);
    }
  });
});

describe('priorityPlacementLockReason', () => {
  it('terkunci hanya pada metode prioritas yang masih berjalan', () => {
    expect(priorityPlacementLockReason('prioritas', 'berjalan')).toContain(
      'tab Prioritas',
    );
    expect(priorityPlacementLockReason('prioritas', 'masa_banding')).toBeNull();
    expect(priorityPlacementLockReason('prioritas', 'final')).toBeNull();
    expect(priorityPlacementLockReason('manual', 'berjalan')).toBeNull();
  });
});
