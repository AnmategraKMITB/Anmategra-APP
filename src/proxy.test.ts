import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import proxy, { config } from './proxy';

const getToken = vi.fn();
await vi.mock('next-auth/jwt', () => ({
  getToken: (...args: unknown[]) => getToken(...args) as unknown,
}));

type Result = { kind: 'next' } | { kind: 'redirect'; to: string };

async function run(
  path: string,
  token: { role: string } | null,
): Promise<Result> {
  getToken.mockResolvedValue(token);
  const res = await proxy(new NextRequest(`https://app.test${path}`));
  const location = res.headers.get('location');
  if (location) {
    const url = new URL(location);
    return { kind: 'redirect', to: url.pathname + url.search };
  }
  return { kind: 'next' };
}

beforeEach(() => {
  getToken.mockReset();
});

describe('/manual', () => {
  it('proxy berjalan untuk /manual (tidak dikecualikan matcher)', () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    expect(matcher.test('/manual/forms')).toBe(true);
  });

  it.each(['/manual', '/manual/forms', '/manual/oprec/daftar'])(
    'tanpa login %s terbuka',
    async (path) => {
      expect(await run(path, null)).toEqual({ kind: 'next' });
    },
  );

  it.each(['mahasiswa', 'lembaga', 'admin'])(
    'role %s tidak diberi prefiks role',
    async (role) => {
      expect(await run('/manual/forms', { role })).toEqual({ kind: 'next' });
    },
  );

  it('tidak membuka rute lain yang berawalan sama', async () => {
    expect(await run('/manualx', null)).toEqual({
      kind: 'redirect',
      to: '/authentication',
    });
  });
});

describe('regresi rute lain', () => {
  it('/manage tetap butuh login', async () => {
    expect(await run('/manage/kegiatan', null)).toEqual({
      kind: 'redirect',
      to: '/authentication',
    });
    expect(await run('/manage/kegiatan', { role: 'lembaga' })).toEqual({
      kind: 'next',
    });
  });

  it('/mahasiswa tanpa login dialihkan ke login', async () => {
    expect(await run('/mahasiswa', null)).toEqual({
      kind: 'redirect',
      to: '/authentication',
    });
  });

  it('tautan form tanpa login membawa callbackUrl', async () => {
    expect(await run('/forms/abc', null)).toEqual({
      kind: 'redirect',
      to: '/authentication?callbackUrl=%2Fforms%2Fabc',
    });
  });

  it('alias /f juga membawa callbackUrl', async () => {
    expect(await run('/f/abc', null)).toEqual({
      kind: 'redirect',
      to: '/authentication?callbackUrl=%2Ff%2Fabc',
    });
  });

  it('slug berhuruf besar dipertahankan apa adanya', async () => {
    expect(await run('/forms/Rapat-2026', null)).toEqual({
      kind: 'redirect',
      to: '/authentication?callbackUrl=%2Fforms%2FRapat-2026',
    });
  });
});
