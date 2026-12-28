import { timingSafeEqual } from 'node:crypto';
import { env } from '~/env';
import { runDetection } from '~/server/security/detection';
import { log } from '~/server/security/logger';
import { notifyIncident } from '~/server/security/notify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(req: Request): boolean {
  const secret = env.SECURITY_CRON_SECRET;
  const header = req.headers.get('authorization') ?? '';
  if (!secret || !header.startsWith('Bearer ')) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Menjalankan aturan deteksi D01-D07. Dipanggil cron (Dokploy Schedule atau
 * crontab host) tiap menit: `curl -X POST -H "Authorization: Bearer $SECRET"`.
 * Tanpa SECURITY_CRON_SECRET endpoint selalu menolak.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return new Response(null, { status: 401 });
  const started = Date.now();
  const created = await runDetection();
  await Promise.all(created.map((i) => notifyIncident(i)));
  log.info('security_detection_run', {
    outcome: `${created.length} insiden baru`,
    durationMs: Date.now() - started,
  });
  return Response.json({ created: created.length });
}
