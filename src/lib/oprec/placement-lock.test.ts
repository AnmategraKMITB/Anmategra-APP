import { describe, expect, it } from 'vitest';

import { placementLockReason } from './placement-lock';

describe('placementLockReason (#381)', () => {
  it('terkunci pada Draf/Dibuka tanpa pendaftar', () => {
    expect(placementLockReason('draft', 0)).toContain('Terkunci');
    expect(placementLockReason('open', 0)).toContain('Terkunci');
  });
  it('terbuka bila ada pendaftar atau sudah ditutup', () => {
    expect(placementLockReason('draft', 1)).toBeNull();
    expect(placementLockReason('closed', 0)).toBeNull();
  });
});
