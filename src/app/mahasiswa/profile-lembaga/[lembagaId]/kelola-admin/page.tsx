import { KelolaAdminLembagaPage } from '~/app/_components/kelola-admin/kelola-admin-page';

export default async function Page({
  params,
}: {
  params: Promise<{ lembagaId: string }>;
}) {
  const { lembagaId } = await params;
  return <KelolaAdminLembagaPage lembagaId={lembagaId} basePath="/mahasiswa" />;
}
