/** Metadata request yang dipakai log dan security_event. */
export type RequestMeta = {
  requestId: string;
  ip: string | null;
  ua: string | null;
};

const IP_RE = /^[0-9a-fA-F:.]{3,45}$/;

/**
 * IP klien dari header proxy. Hanya entri paling kiri `x-forwarded-for` yang
 * dipakai, dan bentuknya divalidasi supaya header palsu tidak menyusupkan teks
 * bebas ke log. Dokploy/Traefik menimpa header ini, jadi aman di belakang proxy.
 */
export function clientIp(headers: Headers): string | null {
  const raw =
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headers.get('x-real-ip')?.trim() ??
    null;
  return raw && IP_RE.test(raw) ? raw : null;
}

const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

export function requestMeta(headers: Headers): RequestMeta {
  const incoming = headers.get('x-request-id');
  return {
    requestId:
      incoming && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID(),
    ip: clientIp(headers),
    ua: headers.get('user-agent')?.slice(0, 255) ?? null,
  };
}
