import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

export const env = createEnv({
  /**
   * Specify your server-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars.
   */
  server: {
    DATABASE_URL: z.string().url(),
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    NEXTAUTH_SECRET:
      process.env.NODE_ENV === 'production'
        ? z.string()
        : z.string().optional(),
    NEXTAUTH_URL: z.preprocess(
      // This makes Vercel deployments not fail if you don't set NEXTAUTH_URL
      // Since NextAuth.js automatically uses the VERCEL_URL if present.
      (str) => process.env.VERCEL_URL ?? str,
      // VERCEL_URL doesn't include `https` so it cant be validated as a URL
      process.env.VERCEL ? z.string() : z.string().url(),
    ),
    GOOGLE_CLIENT_ID: z.string(),
    GOOGLE_CLIENT_SECRET: z.string(),
    AZURE_AD_CLIENT_ID: z.string(),
    AZURE_AD_CLIENT_SECRET: z.string(),
    AZURE_AD_TENANT_ID: z.string(),
    /** production | demo; demo mengaktifkan login kredensial dan data uji. */
    APP_ENV: z.enum(['development', 'demo', 'production']).default('development'),
    /** Kata sandi statis untuk /prototype; kosong = hanya superadmin/operator. */
    PROTOTYPE_PASSWORD: z.string().optional(),
    /** Email yang otomatis mendapat role admin setelah login SSO. */
    SUPERADMIN_EMAILS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((email) => email.trim().toLowerCase())
          .filter(Boolean),
      ),
    /** Hash scrypt untuk password akun demo; hanya dipakai saat APP_ENV=demo. */
    DEMO_PASSWORD_HASH: z.string().optional(),
    /** Host admin/demo untuk redirect dan penjagaan deployment. */
    ADMIN_HOST: z.string().optional(),
    DEMO_HOST: z.string().optional(),
    /** Webhook (Discord/Slack) untuk notifikasi insiden severity high. */
    SECURITY_WEBHOOK_URL: z.string().url().optional(),
    /** Secret bearer untuk endpoint job deteksi (/api/security/detect). */
    SECURITY_CRON_SECRET: z.string().min(16).optional(),
  },

  /**
   * Specify your client-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars. To expose them to the client, prefix them with
   * `NEXT_PUBLIC_`.
   */
  client: {
    // NEXT_PUBLIC_CLIENTVAR: z.string(),
    NEXT_PUBLIC_BASE_URL: z.string(),
    /**
     * Measurement ID GA4, mis. "G-XXXXXXXXXX". Opsional supaya build lokal dan
     * preview tetap jalan tanpa analytics; skrip GA hanya dipasang kalau ini
     * terisi.
     */
    NEXT_PUBLIC_GA_ID: z.string().optional(),
    /** Token dari Google Search Console untuk verifikasi lewat meta tag. */
    NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: z.string().optional(),
    /** Aplikasi Microsoft (SPA) untuk unggah berkas OneDrive di Forms; kosong = unggah dinonaktifkan. */
    NEXT_PUBLIC_AZURE_CLIENT_ID: z.string().optional(),
    NEXT_PUBLIC_AZURE_TENANT_ID: z.string().optional(),
    /** Provider jawaban berkas Forms: uploadthing (default) atau google-drive. */
    NEXT_PUBLIC_FORM_FILE_PROVIDER: z
      .enum(['uploadthing', 'google-drive'])
      .default('uploadthing'),
    /** OAuth Client ID Google untuk upload Drive; wajib bila provider google-drive. */
    NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID: z.string().optional(),
    NEXT_PUBLIC_APP_ENV: z
      .enum(['development', 'demo', 'production'])
      .default('development'),
  },

  /**
   * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
   * middlewares) or client-side so we need to destruct manually.
   */
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    AZURE_AD_CLIENT_ID: process.env.AZURE_AD_CLIENT_ID,
    AZURE_AD_CLIENT_SECRET: process.env.AZURE_AD_CLIENT_SECRET,
    AZURE_AD_TENANT_ID: process.env.AZURE_AD_TENANT_ID,
    APP_ENV: process.env.APP_ENV,
    PROTOTYPE_PASSWORD: process.env.PROTOTYPE_PASSWORD,
    SUPERADMIN_EMAILS: process.env.SUPERADMIN_EMAILS,
    DEMO_PASSWORD_HASH: process.env.DEMO_PASSWORD_HASH,
    ADMIN_HOST: process.env.ADMIN_HOST,
    DEMO_HOST: process.env.DEMO_HOST,
    SECURITY_WEBHOOK_URL: process.env.SECURITY_WEBHOOK_URL,
    SECURITY_CRON_SECRET: process.env.SECURITY_CRON_SECRET,
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
    NEXT_PUBLIC_GA_ID: process.env.NEXT_PUBLIC_GA_ID,
    NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION:
      process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
    NEXT_PUBLIC_AZURE_CLIENT_ID: process.env.NEXT_PUBLIC_AZURE_CLIENT_ID,
    NEXT_PUBLIC_AZURE_TENANT_ID: process.env.NEXT_PUBLIC_AZURE_TENANT_ID,
    NEXT_PUBLIC_FORM_FILE_PROVIDER: process.env.NEXT_PUBLIC_FORM_FILE_PROVIDER,
    NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID:
      process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID,
  },
  /**
   * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially
   * useful for Docker builds.
   */
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  /**
   * Makes it so that empty strings are treated as undefined. `SOME_VAR: z.string()` and
   * `SOME_VAR=''` will throw an error.
   */
  emptyStringAsUndefined: true,
});
