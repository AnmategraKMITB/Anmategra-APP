import { HistoriKegiatanPage } from '~/app/_components/histori/histori-page';
import { getServerAuthSession } from '~/server/auth';
import { api } from '~/trpc/server';

export default async function Page({
  params,
}: {
  params: Promise<{ profileKegiatanId: string }>;
}) {
  const { profileKegiatanId } = await params;
  const [session, kegiatan] = await Promise.all([
    getServerAuthSession(),
    api.event.getByID({ id: profileKegiatanId }),
  ]);
  const lembagaId = session?.user.lembagaId;
  return (
    <HistoriKegiatanPage
      kegiatanId={profileKegiatanId}
      lembagaId={lembagaId}
      basePath="/lembaga"
      profileLabel="Kegiatan"
      canEdit={lembagaId !== undefined && kegiatan?.lembaga?.id === lembagaId}
    />
  );
}
