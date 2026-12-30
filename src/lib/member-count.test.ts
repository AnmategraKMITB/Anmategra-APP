import { describe, expect, test } from 'vitest';

import { formatMemberCount } from './member-count';

describe('formatMemberCount', () => {
  test('mengutamakan angka resmi', () => {
    expect(
      formatMemberCount({ memberCount: 1, officialMemberCount: 844 }),
    ).toBe('844 anggota (data resmi)');
  });

  test('tanpa angka resmi memakai anggota yang tercatat', () => {
    expect(
      formatMemberCount({ memberCount: 12, officialMemberCount: null }),
    ).toBe('12 anggota terdaftar');
    expect(
      formatMemberCount({ memberCount: null, officialMemberCount: null }),
    ).toBe('0 anggota terdaftar');
  });
});
