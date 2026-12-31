import { HistoriKegiatanPage } from '~/app/_components/histori/histori-page';

export default async function Page({
  params,
}: {
  params: Promise<{ profileKegiatanId: string }>;
}) {
  const { profileKegiatanId } = await params;
  return (
    <HistoriKegiatanPage
      kegiatanId={profileKegiatanId}
      basePath="/mahasiswa"
      profileLabel="Profil Kegiatan"
      canEdit={false}
    />
  );
}
