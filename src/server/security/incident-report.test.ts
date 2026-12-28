import { describe, expect, it } from 'vitest';

import { buildIncidentReport } from './incident-report';

const base = {
  id: 'abc-123',
  title: 'Brute force login dari 6.6.6.6',
  severity: 'high',
  status: 'closed',
  ruleId: 'D01',
  firstSeen: new Date('2026-01-01T10:00:00Z'),
  lastSeen: new Date('2026-01-01T10:05:00Z'),
  created_at: new Date('2026-01-01T10:06:00Z'),
  triagedAt: new Date('2026-01-01T10:10:00Z'),
  closedAt: new Date('2026-01-01T10:36:00Z'),
  indicators: { ip: '6.6.6.6' },
  notes: null,
  resolution: 'IP diblokir',
  rootCause: null,
  assigneeName: 'Analis',
};

describe('buildIncidentReport', () => {
  const md = buildIncidentReport(base, [
    {
      id: 'e1',
      type: 'login_failure',
      severity: 'low',
      ip: '6.6.6.6',
      ua: 'curl|evil',
      requestId: 'req-1',
      entity: 'azure-ad:wrong-tenant',
      created_at: new Date('2026-01-01T10:00:00Z'),
    },
  ]);

  it('memuat bagian wajib dan pemetaan ATT&CK', () => {
    for (const h of [
      '## 2. Timeline (UTC)',
      '## 4. Indikator (IOC)',
      '## 9. Metrik',
    ]) {
      expect(md).toContain(h);
    }
    expect(md).toContain('T1110 Brute Force');
  });

  it('menghitung MTTD dan MTTR dalam menit', () => {
    expect(md).toContain('MTTD (aktivitas pertama ke terdeteksi): 6 menit');
    expect(md).toContain('MTTR (terdeteksi ke ditutup): 30 menit');
  });

  it('menandai bagian kosong dan meloloskan pipa di tabel', () => {
    expect(md).toContain('_Belum diisi._');
    expect(md).toContain('curl\\|evil');
  });
});
