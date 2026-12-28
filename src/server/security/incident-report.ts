/** Data minimal yang dibutuhkan untuk menyusun laporan insiden. */
export type ReportIncident = {
  id: string;
  title: string;
  severity: string;
  status: string;
  ruleId: string;
  firstSeen: Date;
  lastSeen: Date;
  created_at: Date;
  triagedAt: Date | null;
  closedAt: Date | null;
  indicators: Record<string, unknown> | null;
  notes: string | null;
  resolution: string | null;
  rootCause: string | null;
  assigneeName: string | null;
};

export type ReportEvent = {
  id: string;
  type: string;
  severity: string;
  ip: string | null;
  ua: string | null;
  requestId: string | null;
  entity: string | null;
  created_at: Date;
};

export const ATTACK_BY_RULE: Record<string, string> = {
  D01: 'T1110 Brute Force',
  D02: 'T1110.003 Password Spraying',
  D03: 'T1098 Account Manipulation',
  D04: 'T1530 Data from Cloud Storage / T1567 Exfiltration Over Web Service',
  D05: 'T1087 Account Discovery',
  D06: 'T1078 Valid Accounts',
  D07: 'T1190 Exploit Public-Facing Application',
};

const iso = (d: Date | null) => (d ? d.toISOString() : '-');
const minutes = (a: Date | null, b: Date | null) =>
  a && b
    ? `${Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000))} menit`
    : '-';
const cell = (v: string | null | undefined) =>
  String(v ?? '-')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ');

/** Menyusun laporan insiden Markdown mengikuti docs/security/incident-report-template.md. */
export function buildIncidentReport(
  incident: ReportIncident,
  events: ReportEvent[],
): string {
  const sorted = [...events].sort(
    (a, b) => a.created_at.getTime() - b.created_at.getTime(),
  );
  const ips = [...new Set(sorted.map((e) => e.ip).filter(Boolean))];
  const uas = [...new Set(sorted.map((e) => e.ua).filter(Boolean))];
  const entities = [...new Set(sorted.map((e) => e.entity).filter(Boolean))];
  const lines: string[] = [
    `# Laporan insiden ${incident.id}`,
    '',
    '| Kolom | Isi |',
    '|---|---|',
    `| Judul | ${cell(incident.title)} |`,
    `| Severity | ${incident.severity} |`,
    `| Status | ${incident.status} |`,
    `| Aturan pendeteksi | ${incident.ruleId} |`,
    `| Pemetaan ATT&CK | ${cell(ATTACK_BY_RULE[incident.ruleId] ?? '-')} |`,
    `| Analis | ${cell(incident.assigneeName)} |`,
    '',
    '## 1. Ringkasan',
    '',
    `${incident.title}. Terdapat ${sorted.length} event terkait antara ${iso(incident.firstSeen)} dan ${iso(incident.lastSeen)}.`,
    '',
    '## 2. Timeline (UTC)',
    '',
    '| Waktu | Kejadian | Sumber |',
    '|---|---|---|',
    `| ${iso(incident.firstSeen)} | Aktivitas pertama | security_event |`,
    `| ${iso(incident.created_at)} | Terdeteksi oleh ${incident.ruleId} | detection |`,
    `| ${iso(incident.triagedAt)} | Triase dimulai | analis |`,
    `| ${iso(incident.closedAt)} | Ditutup | analis |`,
    '',
    '## 3. Deteksi',
    '',
    `Aturan ${incident.ruleId}. Indikator: \`${JSON.stringify(incident.indicators ?? {})}\``,
    '',
    '## 4. Indikator (IOC)',
    '',
    `- IP: ${ips.length ? ips.join(', ') : '-'}`,
    `- User agent: ${uas.length ? uas.map((u) => cell(u)).join('; ') : '-'}`,
    `- Entitas: ${entities.length ? entities.map((e) => cell(e)).join(', ') : '-'}`,
    '',
    '## 5. Event terkait',
    '',
    '| Waktu | Tipe | Severity | IP | Request ID |',
    '|---|---|---|---|---|',
    ...sorted
      .slice(0, 100)
      .map(
        (e) =>
          `| ${iso(e.created_at)} | ${e.type} | ${e.severity} | ${cell(e.ip)} | ${cell(e.requestId)} |`,
      ),
    ...(sorted.length > 100
      ? ['', `_${sorted.length - 100} event lain tidak ditampilkan._`]
      : []),
    '',
    '## 6. Akar masalah',
    '',
    incident.rootCause ?? '_Belum diisi._',
    '',
    '## 7. Containment dan remediasi',
    '',
    incident.resolution ?? '_Belum diisi._',
    '',
    '## 8. Catatan analis',
    '',
    incident.notes ?? '_Tidak ada._',
    '',
    '## 9. Metrik',
    '',
    `- MTTD (aktivitas pertama ke terdeteksi): ${minutes(incident.firstSeen, incident.created_at)}`,
    `- MTTR (terdeteksi ke ditutup): ${minutes(incident.created_at, incident.closedAt)}`,
    '',
  ];
  return lines.join('\n');
}
