import { type Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { PengumumanList } from '~/app/_components/oprec/pengumuman/pengumuman-list';
import { BestStaffSection } from '~/app/_components/profil/best-staff-section';
import { ProfilLembagaView } from '~/app/_components/profil/profil-lembaga-view';
import { getServerAuthSession } from '~/server/auth';
import { type RouterOutputs } from '~/trpc/react';
import { api } from '~/trpc/server';

// Dipakai generateMetadata dan halaman; cache() membuat query-nya cukup jalan sekali per request.
const getLembaga = cache((lembagaId: string) =>
  api.profile.getLembaga({ lembagaId }),
);

export async function generateMetadata(props: {
  params: Promise<{ lembagaId: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const { lembagaData } = await getLembaga(params.lembagaId);

  return {
    // Suffix '| Anmategra' datang dari title.template di root layout.
    title: lembagaData?.name,
    description: lembagaData?.description ?? 'Profil lembaga kemahasiswaan.',
    // Halaman ini duplikat dari /profile-lembaga/[id] versi publik dan hanya
    // bisa diakses setelah login. Versi publik yang jadi kanoniknya.
    robots: { index: false, follow: false },
    openGraph: {
      title: lembagaData?.name,
      description: lembagaData?.description ?? lembagaData?.name,
      images: [lembagaData?.users.image || '/images/logo/anmategra-logo.png'],
    },
  };
}

const DetailLembagaPage = async ({
  params,
}: {
  params: Promise<{ lembagaId: string }>;
}) => {
  try {
    const lembagaId = (await params).lembagaId;
    const { lembagaData, newestEvent, highlightedEvent, anggota } =
      await getLembaga(lembagaId);

    const session = await getServerAuthSession();

    let latestBestStaff:
      RouterOutputs['lembaga']['getLatestBestStaffLembaga'] | null = null;
    try {
      latestBestStaff = await api.lembaga.getLatestBestStaffLembaga({
        lembaga_id: lembagaId,
      });
    } catch (error) {
      console.log(
        'No best staff data available for lembaga:',
        lembagaId,
        error,
      );
    }

    let pengumuman: RouterOutputs['oprec']['lembagaAnnouncements'] = [];
    try {
      pengumuman = await api.oprec.lembagaAnnouncements({ lembagaId });
    } catch {
      // Pengumuman opsional; profil tetap tampil tanpanya.
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: lembagaData?.name,
      description: lembagaData?.description,
      logo: lembagaData?.users.image,
      member:
        anggota?.map((member) => ({
          '@type': 'OrganizationRole',
          member: {
            '@type': 'Person',
            name: member.nama,
          },
          roleName: member.posisi || 'Member',
        })) || [],
    };

    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <ProfilLembagaView
          lembagaId={lembagaId}
          lembagaData={lembagaData}
          newestEvent={newestEvent}
          highlightedEvent={highlightedEvent}
          basePath="/mahasiswa"
          anggota={anggota}
          session={session}
          kelolaAdminHref={`/mahasiswa/profile-lembaga/${lembagaId}/kelola-admin`}
        >
          <PengumumanList items={pengumuman} />
          <BestStaffSection
            bestStaff={latestBestStaff}
            historiHref={`/mahasiswa/profile-lembaga/${lembagaId}/histori`}
            isLembaga={true}
            className="pb-12"
          />
        </ProfilLembagaView>
      </>
    );
  } catch (error) {
    redirect('/404');
  }
};

export default DetailLembagaPage;
