import { eq } from 'drizzle-orm';
import { env } from '~/env';
import { db } from '~/server/db';
import { securityIncident } from '~/server/db/schema';

import { log } from './logger';

/** Mengirim ringkasan insiden severity high/critical ke webhook (Discord/Slack-compatible). */
export async function notifyIncident(incident: {
  id: string;
  severity: string;
  title: string;
  ruleId: string;
}): Promise<boolean> {
  if (incident.severity !== 'high' && incident.severity !== 'critical')
    return false;
  const url = env.SECURITY_WEBHOOK_URL;
  if (!url) return false;
  const text = `[${incident.severity.toUpperCase()}] ${incident.ruleId}: ${incident.title}\nID: ${incident.id}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // `content` untuk Discord, `text` untuk Slack.
      body: JSON.stringify({ content: text, text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    await db
      .update(securityIncident)
      .set({ notifiedAt: new Date() })
      .where(eq(securityIncident.id, incident.id));
    return true;
  } catch (error) {
    log.error('security_notify_failed', {
      outcome: incident.ruleId,
      extra: { error: error instanceof Error ? error.message : 'unknown' },
    });
    return false;
  }
}
