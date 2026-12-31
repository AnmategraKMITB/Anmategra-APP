import { HistoriKegiatanPage } from '~/app/_components/histori/histori-page';
import { getServerAuthSession } from '~/server/auth';

export default async function Page({
  params,
}: {
  params: Promise<{ profileKegiatanId: string }>;
}) {
  const { profileKegiatanId } = await params;
  const session = await getServerAuthSession();
  return (
    <HistoriKegiatanPage
      kegiatanId={profileKegiatanId}
      lembagaId={session?.user.lembagaId}
      basePath="/lembaga"
      profileLabel="Kegiatan"
      canEdit
    />
  );
}
