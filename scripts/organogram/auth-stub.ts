// Pengganti `~/server/auth` khusus skrip di folder ini: router organogram mengimpor
// konteks tRPC, yang menarik NextAuth dan validasi env yang tidak dibutuhkan skrip.
export const getServerAuthSession = async () => null;

/** Dipakai `trpc.ts`; skrip ini membuat konteksnya sendiri. */
export const getServerAuthSessionWithAlt = async () => null;
