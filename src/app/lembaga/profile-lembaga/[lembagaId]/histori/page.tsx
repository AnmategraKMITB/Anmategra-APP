import { HistoriLembagaPage } from '~/app/_components/histori/histori-page';
import { getServerAuthSession } from '~/server/auth';

export default async function Page({
  params,
}: {
  params: Promise<{ lembagaId: string }>;
}) {
  const { lembagaId } = await params;
  const session = await getServerAuthSession();
  return (
    <HistoriLembagaPage
      lembagaId={lembagaId}
      basePath="/lembaga"
      canEdit={session?.user.lembagaId === lembagaId}
    />
  );
}
