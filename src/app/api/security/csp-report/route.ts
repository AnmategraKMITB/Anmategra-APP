import { recordSecurityEvent } from '~/server/security/events';
import { enforceRateLimit } from '~/server/security/rate-limit';
import { requestMeta } from '~/server/security/request-meta';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FIELDS = [
  'violated-directive',
  'effective-directive',
  'blocked-uri',
  'document-uri',
  'disposition',
] as const;

/** Menerima laporan pelanggaran CSP (format report-uri) dan mencatatnya. */
export async function POST(req: Request) {
  const meta = requestMeta(req.headers);
  const limited = await enforceRateLimit(
    { name: 'csp-report', limit: 30, windowSec: 60 },
    meta,
  );
  if (limited) return limited;

  let body: unknown;
  try {
    body = JSON.parse((await req.text()).slice(0, 8_000));
  } catch {
    return new Response(null, { status: 204 });
  }
  const report = (body as { 'csp-report'?: Record<string, unknown> })?.[
    'csp-report'
  ];
  if (report && typeof report === 'object') {
    const metadata: Record<string, unknown> = {};
    for (const f of FIELDS) {
      const v = report[f];
      if (typeof v === 'string') metadata[f] = v.slice(0, 200);
    }
    await recordSecurityEvent({
      type: 'csp_violation',
      severity: 'info',
      ip: meta.ip,
      ua: meta.ua,
      requestId: meta.requestId,
      metadata,
    });
  }
  return new Response(null, { status: 204 });
}
