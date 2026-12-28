/**
 * Header keamanan untuk semua respons. Dipakai `next.config.js` (berkas ESM
 * biasa, jadi modul ini JS murni) dan diuji di security-headers.test.ts.
 *
 * CSP dimulai sebagai Report-Only: pelanggaran dilaporkan ke
 * /api/security/csp-report (jadi security_event) tanpa memblokir halaman.
 * Naikkan ke `Content-Security-Policy` setelah laporan bersih.
 */
export const CSP_DIRECTIVES = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https://login.microsoftonline.com https://accounts.google.com",
  // Next.js membutuhkan inline untuk hidrasi; nonce menyusul saat CSP ditegakkan.
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://alcdn.msauth.net https://apis.google.com https://accounts.google.com https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://utfs.io https://*.ufs.sh https://utfs.uploadthing.com https://images.unsplash.com https://www.google-analytics.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.uploadthing.com https://*.ufs.sh https://login.microsoftonline.com https://graph.microsoft.com https://*.sharepoint.com https://*.google-analytics.com https://*.analytics.google.com https://www.googleapis.com https://*.googletagmanager.com",
  "frame-src 'self' https://login.microsoftonline.com https://accounts.google.com https://drive.google.com https://docs.google.com",
  "report-uri /api/security/csp-report",
].join("; ");

export const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Content-Security-Policy-Report-Only", value: CSP_DIRECTIVES },
];
