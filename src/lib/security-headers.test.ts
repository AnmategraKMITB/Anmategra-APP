import { describe, expect, it } from 'vitest';

import { CSP_DIRECTIVES, SECURITY_HEADERS } from './security-headers.js';

describe('security headers', () => {
  const keys = SECURITY_HEADERS.map((h) => h.key);
  it('memuat header wajib', () => {
    for (const k of [
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]) {
      expect(keys).toContain(k);
    }
  });
  it('CSP melarang framing, object, dan melapor ke endpoint sendiri', () => {
    expect(CSP_DIRECTIVES).toContain("frame-ancestors 'none'");
    expect(CSP_DIRECTIVES).toContain("object-src 'none'");
    expect(CSP_DIRECTIVES).toContain('report-uri /api/security/csp-report');
  });
});
