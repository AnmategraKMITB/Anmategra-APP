import { recordSecurityEvent } from './events';
import { type RequestMeta } from './request-meta';

/**
 * Mencatat perubahan hak akses ke security_event (bahan aturan D03).
 * `meta` boleh kosong; ip/ua diambil dari header request berjalan.
 */
export function recordPrivilegeChange(opts: {
  type: 'role_change' | 'permission_change';
  actorId: string;
  targetId: string;
  detail: Record<string, unknown>;
  meta?: RequestMeta;
}) {
  return recordSecurityEvent({
    type: opts.type,
    severity: 'medium',
    actorId: opts.actorId,
    entity: opts.targetId,
    ip: opts.meta?.ip,
    ua: opts.meta?.ua,
    requestId: opts.meta?.requestId,
    metadata: opts.detail,
  });
}
