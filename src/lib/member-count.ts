/**
 * Label jumlah anggota. Angka resmi diutamakan; tanpa itu dipakai jumlah
 * anggota aktif yang tercatat di aplikasi. Labelnya membedakan keduanya.
 */
export function formatMemberCount(lembaga: {
  memberCount: number | null;
  officialMemberCount: number | null;
}): string {
  if (lembaga.officialMemberCount !== null) {
    return `${lembaga.officialMemberCount} anggota (data resmi)`;
  }
  return `${lembaga.memberCount ?? 0} anggota terdaftar`;
}
