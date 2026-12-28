import { db as defaultDb } from '~/server/db';
import { securityEvent } from '~/server/db/schema';

import { log } from './logger';
import { redact } from './logger';
import { requestMeta } from './request-meta';

export const SECURITY_EVENT_TYPES = [
  'login_success',
  'login_failure',
  'logout',
  'rbac_denied',
  'role_change',
  'permission_change',
  'csv_export',
  'bulk_download',
  'upload_rejected',
  'rate_limited',
  'admin_access_denied',
  'demo_login_in_prod',
  'csp_violation',
  'prototype_access_denied',
] as const;
export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];
export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type SecurityEventInput = {
  type: SecurityEventType;
  severity?: Severity;
  actorId?: string | null;
  ip?: string | null;
  ua?: string | null;
  requestId?: string | null;
  entity?: string | null;
  metadata?: Record<string, unknown>;
};

type Db = Pick<typeof defaultDb, 'insert'>;

/**
 * Melengkapi ip/ua/requestId dari header request yang sedang berjalan bila
 * pemanggil tidak menyertakannya (mis. callback NextAuth). Diam-diam kosong di
 * luar konteks request (tes, skrip).
 */
async function ambientMeta() {
  try {
    const { headers } = await import('next/headers');
    return requestMeta(await headers());
  } catch {
    return null;
  }
}

/**
 * Mencatat satu kejadian keamanan. Tidak pernah melempar: kegagalan telemetri
 * tidak boleh menggagalkan permintaan pengguna. Metadata disaring `redact`.
 * Mengembalikan id baris, atau null bila gagal.
 */
export async function recordSecurityEvent(
  input: SecurityEventInput,
  database: Db = defaultDb,
): Promise<string | null> {
  const severity = input.severity ?? 'info';
  const ambient =
    input.ip === undefined && database === defaultDb
      ? await ambientMeta()
      : null;
  const ip = input.ip ?? ambient?.ip ?? null;
  const ua = input.ua ?? ambient?.ua ?? null;
  const requestId = input.requestId ?? ambient?.requestId ?? null;
  try {
    const [row] = await database
      .insert(securityEvent)
      .values({
        type: input.type,
        severity,
        actorId: input.actorId ?? null,
        ip,
        ua: ua?.slice(0, 255) ?? null,
        requestId,
        entity: input.entity?.slice(0, 255) ?? null,
        metadata: input.metadata
          ? (redact(input.metadata) as Record<string, unknown>)
          : null,
      })
      .returning({ id: securityEvent.id });
    log[severity === 'high' || severity === 'critical' ? 'warn' : 'info'](
      `security.${input.type}`,
      {
        requestId,
        userId: input.actorId,
        ip,
        ua,
        outcome: severity,
      },
    );
    return row?.id ?? null;
  } catch (error) {
    log.error('security_event_write_failed', {
      outcome: input.type,
      extra: { error: error instanceof Error ? error.name : 'unknown' },
    });
    return null;
  }
}
