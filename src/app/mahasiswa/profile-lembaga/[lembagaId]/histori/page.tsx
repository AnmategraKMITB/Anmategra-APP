import { redirect } from 'next/navigation';
import { HistoriLembagaPage } from '~/app/_components/histori/histori-page';
import { getServerAuthSession } from '~/server/auth';

export default async function Page({
  params,
}: {
  params: Promise<{ lembagaId: string }>;
}) {
  const { lembagaId } = await params;
  const session = await getServerAuthSession();
  if (!session?.user.id) redirect('/authentication');
  return (
    <HistoriLembagaPage
      lembagaId={lembagaId}
      basePath="/mahasiswa"
      profileLabel="Profil Lembaga"
      canEdit={false}
    />
  );
}
