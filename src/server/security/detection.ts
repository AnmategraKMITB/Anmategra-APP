import { sql } from 'drizzle-orm';
import { db as defaultDb } from '~/server/db';
import { securityIncident } from '~/server/db/schema';

import { type Severity } from './events';
import { pruneRateLimits } from './rate-limit';

type Db = Pick<typeof defaultDb, 'execute' | 'insert' | 'update'>;

/** Hasil satu temuan aturan sebelum dijadikan insiden. */
export type Finding = {
  ruleId: string;
  severity: Severity;
  title: string;
  /** Kunci pembeda subjek (IP/akun) agar satu pola tidak membuat insiden ganda. */
  dedupKey: string;
  firstSeen: Date;
  lastSeen: Date;
  eventIds: string[];
  indicators: Record<string, unknown>;
};

export type Rule = {
  id: string;
  name: string;
  /** Teknik MITRE ATT&CK terkait. */
  attack: string;
  find: (db: Db, now: Date) => Promise<Finding[]>;
};

type Row = Record<string, unknown>;
const rows = async (db: Db, q: ReturnType<typeof sql>) =>
  (await db.execute(q)) as unknown as Row[];
const ids = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
const date = (v: unknown) => new Date(v as string | Date);

/** Ambang aturan; satu tempat supaya mudah disetel dan diuji. */
export const THRESHOLDS = {
  bruteForce: { failures: 10, windowMin: 10 },
  spray: { accounts: 5, windowMin: 10 },
  massExport: { exports: 5, windowMin: 10 },
  enumeration: { denials: 30, windowMin: 5 },
  offHoursUtc: { fromHour: 17, toHour: 22 }, // 00:00-05:00 WIB
} as const;

export const RULES: Rule[] = [
  {
    id: 'D01',
    name: 'Brute force login',
    attack: 'T1110',
    async find(db, now) {
      const nowIso = now.toISOString();
      const t = THRESHOLDS.bruteForce;
      const r = await rows(
        db,
        sql`SELECT ip, count(*)::int AS n, min(created_at) AS first, max(created_at) AS last,
                   array_agg(id) AS ids
            FROM anmategra_security_event
            WHERE type = 'login_failure' AND ip IS NOT NULL
              AND created_at > ${nowIso}::timestamptz - (${t.windowMin} * interval '1 minute')
            GROUP BY ip HAVING count(*) >= ${t.failures}`,
      );
      return r.map((x) => ({
        ruleId: 'D01',
        severity: 'high' as const,
        title: `Brute force login dari ${String(x.ip)}`,
        dedupKey: String(x.ip),
        firstSeen: date(x.first),
        lastSeen: date(x.last),
        eventIds: ids(x.ids),
        indicators: { ip: x.ip, failures: x.n, windowMin: t.windowMin },
      }));
    },
  },
  {
    id: 'D02',
    name: 'Password spray',
    attack: 'T1110.003',
    async find(db, now) {
      const nowIso = now.toISOString();
      const t = THRESHOLDS.spray;
      const r = await rows(
        db,
        sql`SELECT ip, count(DISTINCT coalesce(actor_id, entity))::int AS n,
                   min(created_at) AS first, max(created_at) AS last, array_agg(id) AS ids
            FROM anmategra_security_event
            WHERE type = 'login_failure' AND ip IS NOT NULL
              AND created_at > ${nowIso}::timestamptz - (${t.windowMin} * interval '1 minute')
            GROUP BY ip HAVING count(DISTINCT coalesce(actor_id, entity)) >= ${t.accounts}`,
      );
      return r.map((x) => ({
        ruleId: 'D02',
        severity: 'high' as const,
        title: `Password spray dari ${String(x.ip)}`,
        dedupKey: String(x.ip),
        firstSeen: date(x.first),
        lastSeen: date(x.last),
        eventIds: ids(x.ids),
        indicators: { ip: x.ip, distinctTargets: x.n, windowMin: t.windowMin },
      }));
    },
  },
  {
    id: 'D03',
    name: 'Eskalasi hak akses',
    attack: 'T1098',
    async find(db, now) {
      const nowIso = now.toISOString();
      const t = THRESHOLDS.offHoursUtc;
      // Perubahan role/izin di luar jam kerja, atau oleh aktor yang bukan superadmin.
      const r = await rows(
        db,
        sql`SELECT e.id, e.actor_id, e.entity, e.created_at, e.type,
                   (u.role IS DISTINCT FROM 'admin') AS non_super
            FROM anmategra_security_event e
            LEFT JOIN anmategra_user u ON u.id = e.actor_id
            WHERE e.type IN ('role_change', 'permission_change')
              AND e.created_at > ${nowIso}::timestamptz - interval '15 minutes'
              AND ( u.role IS DISTINCT FROM 'admin'
                    OR extract(hour from e.created_at at time zone 'UTC') >= ${t.fromHour}
                    AND extract(hour from e.created_at at time zone 'UTC') < ${t.toHour} )`,
      );
      return r.map((x) => ({
        ruleId: 'D03',
        severity: 'high' as const,
        title: `Perubahan hak akses mencurigakan (${String(x.type)})`,
        dedupKey: String(x.id),
        firstSeen: date(x.created_at),
        lastSeen: date(x.created_at),
        eventIds: [String(x.id)],
        indicators: {
          actorId: x.actor_id,
          targetId: x.entity,
          nonSuperadmin: x.non_super,
        },
      }));
    },
  },
  {
    id: 'D04',
    name: 'Ekspor data massal',
    attack: 'T1530',
    async find(db, now) {
      const nowIso = now.toISOString();
      const t = THRESHOLDS.massExport;
      const r = await rows(
        db,
        sql`SELECT actor_id, count(*)::int AS n, min(created_at) AS first, max(created_at) AS last,
                   array_agg(id) AS ids
            FROM anmategra_security_event
            WHERE type IN ('csv_export', 'bulk_download') AND actor_id IS NOT NULL
              AND created_at > ${nowIso}::timestamptz - (${t.windowMin} * interval '1 minute')
            GROUP BY actor_id HAVING count(*) >= ${t.exports}`,
      );
      return r.map((x) => ({
        ruleId: 'D04',
        severity: 'medium' as const,
        title: `Ekspor data berulang oleh akun ${String(x.actor_id)}`,
        dedupKey: String(x.actor_id),
        firstSeen: date(x.first),
        lastSeen: date(x.last),
        eventIds: ids(x.ids),
        indicators: {
          actorId: x.actor_id,
          exports: x.n,
          windowMin: t.windowMin,
        },
      }));
    },
  },
  {
    id: 'D05',
    name: 'Lonjakan penolakan akses',
    attack: 'T1087',
    async find(db, now) {
      const nowIso = now.toISOString();
      const t = THRESHOLDS.enumeration;
      const r = await rows(
        db,
        sql`SELECT coalesce(actor_id, ip) AS subject, count(*)::int AS n,
                   min(created_at) AS first, max(created_at) AS last, array_agg(id) AS ids
            FROM anmategra_security_event
            WHERE type IN ('rbac_denied', 'admin_access_denied')
              AND coalesce(actor_id, ip) IS NOT NULL
              AND created_at > ${nowIso}::timestamptz - (${t.windowMin} * interval '1 minute')
            GROUP BY coalesce(actor_id, ip) HAVING count(*) >= ${t.denials}`,
      );
      return r.map((x) => ({
        ruleId: 'D05',
        severity: 'medium' as const,
        title: `Lonjakan 401/403 dari ${String(x.subject)}`,
        dedupKey: String(x.subject),
        firstSeen: date(x.first),
        lastSeen: date(x.last),
        eventIds: ids(x.ids),
        indicators: {
          subject: x.subject,
          denials: x.n,
          windowMin: t.windowMin,
        },
      }));
    },
  },
  {
    id: 'D06',
    name: 'Login admin dari IP atau perangkat baru',
    attack: 'T1078',
    async find(db, now) {
      const nowIso = now.toISOString();
      const r = await rows(
        db,
        sql`SELECT e.id, e.actor_id, e.ip, e.ua, e.created_at
            FROM anmategra_security_event e
            JOIN anmategra_user u ON u.id = e.actor_id AND u.role = 'admin'
            WHERE e.type = 'login_success' AND e.ip IS NOT NULL
              AND e.created_at > ${nowIso}::timestamptz - interval '15 minutes'
              AND NOT EXISTS (
                SELECT 1 FROM anmategra_security_event p
                WHERE p.type = 'login_success' AND p.actor_id = e.actor_id
                  AND p.id <> e.id AND p.created_at < e.created_at
                  AND (p.ip = e.ip OR p.ua IS NOT DISTINCT FROM e.ua))
              AND EXISTS (
                SELECT 1 FROM anmategra_security_event p
                WHERE p.type = 'login_success' AND p.actor_id = e.actor_id
                  AND p.id <> e.id AND p.created_at < e.created_at)`,
      );
      return r.map((x) => ({
        ruleId: 'D06',
        severity: 'medium' as const,
        title: `Login admin dari IP/perangkat baru (${String(x.ip)})`,
        dedupKey: String(x.id),
        firstSeen: date(x.created_at),
        lastSeen: date(x.created_at),
        eventIds: [String(x.id)],
        indicators: { actorId: x.actor_id, ip: x.ip },
      }));
    },
  },
  {
    id: 'D07',
    name: 'Akses endpoint demo/prototype di produksi',
    attack: 'T1190',
    async find(db, now) {
      const nowIso = now.toISOString();
      const r = await rows(
        db,
        sql`SELECT id, ip, type, entity, created_at
            FROM anmategra_security_event
            WHERE type IN ('demo_login_in_prod', 'prototype_access_denied')
              AND created_at > ${nowIso}::timestamptz - interval '15 minutes'`,
      );
      return r.map((x) => ({
        ruleId: 'D07',
        severity: 'high' as const,
        title: `Percobaan akses fitur demo/prototype di produksi (${String(x.type)})`,
        dedupKey: String(x.id),
        firstSeen: date(x.created_at),
        lastSeen: date(x.created_at),
        eventIds: [String(x.id)],
        indicators: { ip: x.ip, entity: x.entity },
      }));
    },
  },
];

/**
 * Menjalankan semua aturan dan membuat insiden. Bila sudah ada insiden terbuka
 * (status bukan `closed`) untuk aturan + subjek yang sama, insiden itu
 * diperbarui (`lastSeen`, event terkait), bukan dibuat ganda.
 * Mengembalikan insiden baru yang perlu dinotifikasi.
 */
export async function runDetection(
  db: Db = defaultDb,
  now: Date = new Date(),
  rules: Rule[] = RULES,
): Promise<
  { id: string; severity: Severity; title: string; ruleId: string }[]
> {
  const created: {
    id: string;
    severity: Severity;
    title: string;
    ruleId: string;
  }[] = [];
  for (const rule of rules) {
    const findings = await rule.find(db, now);
    for (const f of findings) {
      const updated = await db
        .update(securityIncident)
        .set({
          lastSeen: f.lastSeen,
          relatedEvents: sql`(SELECT coalesce(jsonb_agg(DISTINCT v), '[]'::jsonb)
            FROM jsonb_array_elements_text(${securityIncident.relatedEvents} || ${JSON.stringify(f.eventIds)}::jsonb) v)`,
          indicators: f.indicators,
        })
        .where(
          sql`${securityIncident.ruleId} = ${f.ruleId}
              AND ${securityIncident.dedupKey} = ${f.dedupKey}
              AND ${securityIncident.status} <> 'closed'`,
        )
        .returning({ id: securityIncident.id });
      if (updated.length > 0) continue;

      const [row] = await db
        .insert(securityIncident)
        .values({
          title: f.title,
          severity: f.severity,
          ruleId: f.ruleId,
          dedupKey: f.dedupKey,
          firstSeen: f.firstSeen,
          lastSeen: f.lastSeen,
          relatedEvents: f.eventIds,
          indicators: { ...f.indicators, attack: rule.attack },
        })
        .returning({ id: securityIncident.id });
      if (row) {
        created.push({
          id: row.id,
          severity: f.severity,
          title: f.title,
          ruleId: f.ruleId,
        });
      }
    }
  }
  await pruneRateLimits(db);
  return created;
}
