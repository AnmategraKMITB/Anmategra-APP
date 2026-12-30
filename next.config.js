import process from 'node:process';

/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
await import('./src/env.js');

/** @type {import("next").NextConfig} */
const config = {
  // `next dev` tidak menulis blok petunjuknya ke AGENTS.md; isinya dirawat manual.
  agentRules: false,
  // Tipe dicek terpisah oleh `bun run check` (`bun check`, job "Typecheck" di
  // CI), termasuk .next/types dari `next typegen`. Pengecekan bawaan `next
  // build` hanya mengulang pekerjaan yang sama.
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // Runner CI selalu mulai dingin. Menulis cache Turbopack ke disk lalu
    // mengunggahnya (~200 MB) lebih lama daripada waktu yang dihemat.
    turbopackFileSystemCacheForBuild: !process.env.GITHUB_ACTIONS,
    optimizeCss: true,
  },
  images: {
    // Default-nya 60 dtk: tiap menit varian gambar kedaluwarsa dan di-resize
    // ulang oleh proses Node (CPU). Gambar upload punya URL unik per file,
    // jadi aman di-cache lama.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Kurangi jumlah varian lebar yang mungkin diminta browser.
    deviceSizes: [640, 828, 1080, 1280, 1920],
    imageSizes: [32, 64, 128, 256],
    remotePatterns: [
      {
        hostname: 'lh3.googleusercontent.com',
      },
      {
        hostname: 'utfs.uploadthing.com',
      },
      {
        hostname: 'utfs.io',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
    ],
  },
  // headers: async () => {
  //     return [
  //         {
  //             source: "/api/trpc/profil",
  //             headers: [
  //                 {
  //                     key: "Cache-Control",
  //                     value: "public, s-maxage=90, max-age=90",
  //                 },
  //             ],
  //         },
  //     ];
  // },
};

export default config;
