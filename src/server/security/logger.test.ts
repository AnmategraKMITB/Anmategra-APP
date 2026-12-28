import { describe, expect, it } from 'vitest';

import { buildLogLine, redact } from './logger';
import { clientIp, requestMeta } from './request-meta';

describe('logger', () => {
  it('menghasilkan satu baris JSON dengan skema tetap', () => {
    const line = buildLogLine(
      'info',
      'api_request',
      {
        requestId: 'r1',
        userId: 'u1',
        ip: '1.2.3.4',
        path: 'query:a.b',
        outcome: 'ok',
        durationMs: 5,
      },
      new Date('2026-01-01T00:00:00Z'),
    );
    expect(JSON.parse(line)).toEqual({
      ts: '2026-01-01T00:00:00.000Z',
      level: 'info',
      event: 'api_request',
      requestId: 'r1',
      userId: 'u1',
      ip: '1.2.3.4',
      path: 'query:a.b',
      outcome: 'ok',
      durationMs: 5,
    });
    expect(line).not.toContain('\n');
  });

  it('menyensor kunci sensitif dan PII di payload', () => {
    const out = redact({
      password: 'x',
      nested: { accessToken: 'abc', email: 'a@b.c', nim: 13520001, name: 'ok' },
      list: [{ secret: 's' }],
    }) as {
      password: string;
      nested: Record<string, unknown>;
      list: Record<string, unknown>[];
    };
    expect(out.password).toBe('[redacted]');
    expect(out.nested.accessToken).toBe('[redacted]');
    expect(out.nested.email).toBe('[redacted]');
    expect(out.nested.nim).toBe('[redacted]');
    expect(out.nested.name).toBe('ok');
    expect(out.list[0]?.secret).toBe('[redacted]');
  });

  it('memangkas string panjang dan membatasi kedalaman', () => {
    const out = redact({
      a: 'x'.repeat(500),
      d: { d: { d: { d: 1 } } },
    }) as Record<string, any>;
    expect(out.a).toHaveLength(201);
    expect(JSON.stringify(out.d)).toContain('[depth]');
  });
});

describe('request-meta', () => {
  it('mengambil IP paling kiri dan menolak header palsu', () => {
    expect(
      clientIp(new Headers({ 'x-forwarded-for': '9.9.9.9, 10.0.0.1' })),
    ).toBe('9.9.9.9');
    expect(
      clientIp(new Headers({ 'x-forwarded-for': '<script>alert(1)</script>' })),
    ).toBeNull();
  });

  it('memakai x-request-id yang valid, selain itu membuat baru', () => {
    expect(
      requestMeta(new Headers({ 'x-request-id': 'abcd-1234-efgh' })).requestId,
    ).toBe('abcd-1234-efgh');
    const fresh = requestMeta(
      new Headers({ 'x-request-id': 'bad id!' }),
    ).requestId;
    expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
  });
});
