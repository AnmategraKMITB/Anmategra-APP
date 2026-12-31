import { Lock } from 'lucide-react';
import { RaporBreadcrumb } from '~/app/_components/breadcrumb';
import { api } from '~/trpc/server';

import RaporIndividuPage from './rapor-individu-page';

interface RaporPublikProps {
  mahasiswaId: string;
  /** Awalan tautan breadcrumb: `/mahasiswa`, atau kosong untuk area lembaga. */
  basePath: '' | '/mahasiswa';
  /** Tujuan semua tautan breadcrumb saat rapor gagal dimuat. */
  errorHref?: string;
}

function breadcrumb(label: string, profileHref: string, mahasiswaId: string) {
  return [
    { label, href: profileHref },
    { label: 'Rapor Individu', href: `${profileHref}/rapor/${mahasiswaId}` },
  ];
}

function errorBreadcrumb(
  items: { label: string; href: string }[],
  errorHref?: string,
) {
  if (!errorHref) return items;
  return items.map(({ label }) => ({ label, href: errorHref }));
}

function RaporGagal({
  error,
  items,
  errorHref,
}: {
  error: unknown;
  items: { label: string; href: string }[];
  errorHref?: string;
}) {
  return (
    <main className="flex min-h-screen w-full flex-col overflow-hidden p-4 sm:p-6 md:p-8">
      <div className="mb-6 flex flex-col border-b border-neutral-400 pb-4 sm:mb-7 sm:pb-6 md:mb-8 md:pb-7">
        <h1 className="mb-2 text-2xl font-semibold text-neutral-1000 sm:text-3xl md:text-[32px]">
          Rapor Individu
        </h1>
        <RaporBreadcrumb items={errorBreadcrumb(items, errorHref)} />
      </div>
      <div className="flex flex-col items-center justify-center space-y-8 py-6 text-center sm:py-8">
        <Lock className="size-20 text-neutral-500" />
        <p className="text-sm text-neutral-500 sm:text-base">
          {error instanceof Error &&
          error.message.includes('tidak dapat diakses')
            ? 'Rapor tidak dapat diakses. Rapor mungkin tidak dipublikasikan.'
            : 'Gagal memuat data rapor individu'}
        </p>
      </div>
    </main>
  );
}

/** Rapor seorang anggota lembaga, dibuka dari profil lembaganya. */
export async function RaporLembagaPublikPage({
  lembagaId,
  mahasiswaId,
  basePath,
  errorHref,
}: RaporPublikProps & { lembagaId: string }) {
  const items = breadcrumb(
    'Profile Lembaga',
    `${basePath}/profile-lembaga/${lembagaId}`,
    mahasiswaId,
  );
  const [result] = await Promise.allSettled([
    Promise.all([
      api.rapor.getNilaiLembagaIndividuPublic({
        lembaga_id: lembagaId,
        mahasiswa_id: mahasiswaId,
      }),
      api.profil.getAllProfilLembaga({ lembaga_id: lembagaId }),
      api.profil.getAllProfilKM(),
    ]),
  ]);
  if (result.status === 'rejected') {
    return (
      <RaporGagal error={result.reason} items={items} errorHref={errorHref} />
    );
  }
  const [raporData, profilData, profilKMData] = result.value;
  return (
    <RaporIndividuPage
      raporData={raporData}
      profilData={profilData}
      profilKMData={profilKMData}
      isLembaga={true}
      id={lembagaId}
      breadcrumbItems={items}
      canEdit={false}
    />
  );
}

/** Rapor seorang panitia, dibuka dari profil kegiatannya. */
export async function RaporKegiatanPublikPage({
  kegiatanId,
  mahasiswaId,
  basePath,
  errorHref,
}: RaporPublikProps & { kegiatanId: string }) {
  const items = breadcrumb(
    'Profile Kegiatan',
    `${basePath}/profile-kegiatan/${kegiatanId}`,
    mahasiswaId,
  );
  const [result] = await Promise.allSettled([
    Promise.all([
      api.rapor.getNilaiKegiatanIndividuPublic({
        event_id: kegiatanId,
        mahasiswa_id: mahasiswaId,
      }),
      api.profil.getAllProfilKegiatan({ event_id: kegiatanId }),
      api.profil.getAllProfilKM(),
    ]),
  ]);
  if (result.status === 'rejected') {
    return (
      <RaporGagal error={result.reason} items={items} errorHref={errorHref} />
    );
  }
  const [raporData, profilData, profilKMData] = result.value;
  return (
    <RaporIndividuPage
      raporData={raporData}
      profilData={profilData}
      profilKMData={profilKMData}
      isLembaga={false}
      id={kegiatanId}
      breadcrumbItems={items}
      canEdit={false}
    />
  );
}
