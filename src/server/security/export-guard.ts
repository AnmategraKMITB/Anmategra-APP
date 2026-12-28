import { getServerAuthSession } from '~/server/auth';

import { recordSecurityEvent } from './events';
import { RATE_RULES, enforceRateLimit } from './rate-limit';
import { requestMeta } from './request-meta';

/**
 * Pagar ekspor data massal: batasi laju per akun (atau IP) dan catat
 * `csv_export` ke security_event supaya aturan D04 bisa mendeteksi ekspor
 * berlebihan. Mengembalikan Response 429 bila melewati batas, selain itu null.
 * Dipanggil sebelum pekerjaan berat; akses sebenarnya tetap diperiksa router.
 */
export async function guardExport(
  req: Request,
  entity: string,
  format = 'csv',
): Promise<Response | null> {
  const meta = requestMeta(req.headers);
  const session = await getServerAuthSession();
  const actorId = session?.user.id ?? null;
  const limited = await enforceRateLimit(RATE_RULES.export, meta, actorId);
  if (limited) return limited;
  await recordSecurityEvent({
    type: 'csv_export',
    severity: 'info',
    actorId,
    ip: meta.ip,
    ua: meta.ua,
    requestId: meta.requestId,
    entity,
    metadata: { format },
  });
  return null;
}
