import { KelolaAdminKegiatanPage } from '~/app/_components/kelola-admin/kelola-admin-page';

export default async function Page({
  params,
}: {
  params: Promise<{ profileKegiatanId: string }>;
}) {
  const { profileKegiatanId } = await params;
  return (
    <KelolaAdminKegiatanPage
      kegiatanId={profileKegiatanId}
      basePath="/mahasiswa"
    />
  );
}
