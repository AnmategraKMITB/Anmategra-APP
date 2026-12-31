import { type Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { PengumumanList } from '~/app/_components/oprec/pengumuman/pengumuman-list';
import { BestStaffSection } from '~/app/_components/profil/best-staff-section';
import { ProfilKegiatanView } from '~/app/_components/profil/profil-kegiatan-view';
import { getServerAuthSession } from '~/server/auth';
import { type RouterOutputs } from '~/trpc/react';
import { api } from '~/trpc/server';

// Dipakai generateMetadata dan halaman; cache() membuat query-nya cukup jalan sekali per request.
const getKegiatan = cache((kegiatanId: string) =>
  api.profile.getKegiatan({ kegiatanId }),
);

export async function generateMetadata(props: {
  params: Promise<{ profileKegiatanId: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const { kegiatan } = await getKegiatan(params.profileKegiatanId);

  return {
    // Suffix '| Anmategra' datang dari title.template di root layout.
    title: kegiatan?.name,
    description: kegiatan?.description ?? 'Detail kegiatan mahasiswa.',
    // Halaman ini duplikat dari /profile-kegiatan/[id] versi publik dan hanya
    // bisa diakses setelah login. Versi publik yang jadi kanoniknya.
    robots: { index: false, follow: false },
    openGraph: {
      title: kegiatan?.name,
      description: kegiatan?.description ?? kegiatan?.name,
      images: [kegiatan?.image || '/images/logo/anmategra-logo.png'],
      type: 'website',
    },
  };
}

const ProfileKegiatan = async ({
  params,
}: {
  params: Promise<{ profileKegiatanId: string }>;
}) => {
  try {
    const query = (await params).profileKegiatanId;
    const { kegiatan, lembaga, participant, daftarLink } =
      await getKegiatan(query);

    let pengumuman: RouterOutputs['oprec']['lembagaAnnouncements'] = [];
    try {
      if (lembaga?.id) {
        pengumuman = await api.oprec.lembagaAnnouncements({
          lembagaId: lembaga.id,
          periodId: query,
        });
      }
    } catch {
      // Pengumuman opsional; profil tetap tampil tanpanya.
    }

    const session = await getServerAuthSession();
    const userId = session?.user?.id;
    const isParticipant = Boolean(
      userId && participant?.some((member) => member.id === userId),
    );

    let latestBestStaff:
      RouterOutputs['lembaga']['getLatestBestStaffLembaga'] | null = null;
    try {
      latestBestStaff = await api.lembaga.getLatestBestStaffKegiatan({
        event_id: query,
      });
    } catch (error) {
      // console.log('No best staff data available for kegiatan:', query, error);
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Event',
      name: kegiatan?.name,
      description: kegiatan?.description,
      startDate: kegiatan?.start_date,
      endDate: kegiatan?.end_date,
      image: kegiatan?.image,
      organizer: {
        '@type': 'Organization',
        name: lembaga?.name,
      },
    };

    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <ProfilKegiatanView
          kegiatanId={query}
          kegiatan={kegiatan}
          lembaga={lembaga}
          daftarLink={daftarLink}
          basePath="/mahasiswa"
          ajuanAsosiasi={!isParticipant}
          participant={participant}
          session={session}
          kelolaAdminHref={`/mahasiswa/profile-kegiatan/${query}/kelola-admin`}
        >
          <div className="mt-8">
            <PengumumanList items={pengumuman} />
          </div>
          <BestStaffSection
            bestStaff={latestBestStaff}
            historiHref={`/mahasiswa/profile-kegiatan/${query}/histori`}
            isLembaga={false}
            className="mb-8 mt-8"
          />
        </ProfilKegiatanView>
      </>
    );
  } catch (error) {
    redirect('/404');
  }
};

export default ProfileKegiatan;
