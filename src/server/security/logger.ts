/**
 * Logger JSON satu baris untuk stdout (siap ditarik Promtail/Loki).
 * Skema tetap: ts, level, event, requestId, userId, role, ip, ua, path,
 * outcome, durationMs. Kunci lain dibuang, dan kunci sensitif disensor,
 * supaya PII, isi input, token, dan secret tidak pernah ikut tercetak.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFields = {
  requestId?: string | null;
  userId?: string | null;
  role?: string | null;
  ip?: string | null;
  ua?: string | null;
  path?: string | null;
  outcome?: string | null;
  durationMs?: number | null;
  /** Detail tambahan; disaring oleh `redact`. */
  extra?: Record<string, unknown>;
};

const SENSITIVE =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|credential|hash|ktm|email|nim/i;
const MAX_STRING = 200;

/** Menyensor kunci sensitif dan memangkas string panjang; kedalaman dibatasi. */
export function redact(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= 3) return '[depth]';
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((v) => redact(v, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE.test(k) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  return '[unserializable]';
}

export function buildLogLine(
  level: LogLevel,
  event: string,
  fields: LogFields = {},
  now: Date = new Date(),
): string {
  const { extra, ...rest } = fields;
  const base: Record<string, unknown> = {
    ts: now.toISOString(),
    level,
    event,
    requestId: rest.requestId ?? undefined,
    userId: rest.userId ?? undefined,
    role: rest.role ?? undefined,
    ip: rest.ip ?? undefined,
    ua: rest.ua ? rest.ua.slice(0, 120) : undefined,
    path: rest.path ?? undefined,
    outcome: rest.outcome ?? undefined,
    durationMs: rest.durationMs ?? undefined,
  };
  if (extra) base.extra = redact(extra);
  return JSON.stringify(base);
}

function emit(level: LogLevel, event: string, fields?: LogFields) {
  const line = buildLogLine(level, event, fields);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const log = {
  debug: (event: string, fields?: LogFields) => emit('debug', event, fields),
  info: (event: string, fields?: LogFields) => emit('info', event, fields),
  warn: (event: string, fields?: LogFields) => emit('warn', event, fields),
  error: (event: string, fields?: LogFields) => emit('error', event, fields),
};
