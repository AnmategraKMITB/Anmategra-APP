import { describe, expect, test } from 'vitest';

import { isFullFooterPage } from './workspace';

describe('isFullFooterPage', () => {
  test.each([
    '/',
    '/mahasiswa',
    '/lembaga',
    '/apresiasi',
    '/profile-lembaga/abc',
    '/mahasiswa/profile-kegiatan/abc',
    '/lembaga/profile-lembaga/abc',
  ])('footer bergambar di %s', (pathname) => {
    expect(isFullFooterPage(pathname)).toBe(true);
  });

  test.each([
    '/manual',
    '/privasi',
    '/authentication',
    '/admin',
    '/manage/kegiatan/abc',
    '/lembaga/anggota',
    '/mahasiswa/forms/abc',
    '/mahasiswa/profile-mahasiswa/abc',
    '/lembaga/profile-lembaga/abc/rapor/def',
    '/mahasiswa/profile-kegiatan/abc/kelola-admin',
  ])('footer satu baris di %s', (pathname) => {
    expect(isFullFooterPage(pathname)).toBe(false);
  });
});
