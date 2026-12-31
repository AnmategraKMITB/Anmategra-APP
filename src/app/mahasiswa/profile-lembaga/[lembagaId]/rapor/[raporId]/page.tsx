import { RaporLembagaPublikPage } from '~/app/_components/rapor/individu/rapor-publik-page';

export default async function Page({
  params,
}: {
  params: Promise<{ lembagaId: string; raporId: string }>;
}) {
  const { lembagaId, raporId } = await params;
  return (
    <RaporLembagaPublikPage
      lembagaId={lembagaId}
      mahasiswaId={raporId}
      basePath="/mahasiswa"
      errorHref="/mahasiswa/profile-lembaga"
    />
  );
}
