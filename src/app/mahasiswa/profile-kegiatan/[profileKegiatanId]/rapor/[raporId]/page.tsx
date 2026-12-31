import { RaporKegiatanPublikPage } from '~/app/_components/rapor/individu/rapor-publik-page';

export default async function Page({
  params,
}: {
  params: Promise<{ profileKegiatanId: string; raporId: string }>;
}) {
  const { profileKegiatanId, raporId } = await params;
  return (
    <RaporKegiatanPublikPage
      kegiatanId={profileKegiatanId}
      mahasiswaId={raporId}
      basePath="/mahasiswa"
      errorHref="/mahasiswa/profile-kegiatan"
    />
  );
}
