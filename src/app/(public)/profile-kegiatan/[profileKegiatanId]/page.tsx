import { type Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { JsonLd } from '~/app/_components/json-ld';
import { ProfilKegiatanView } from '~/app/_components/profil/profil-kegiatan-view';
import {
  ITB_ADDRESS,
  ITB_ORGANIZATION,
  absoluteUrl,
  breadcrumbJsonLd,
} from '~/lib/seo';
import { api } from '~/trpc/server';

// Dipakai generateMetadata dan halaman; cache() membuat query-nya cukup jalan sekali per request.
const getKegiatanPublic = cache((kegiatanId: string) =>
  api.profile.getKegiatanPublic({ kegiatanId }),
);

export async function generateMetadata(props: {
  params: Promise<{ profileKegiatanId: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const path = `/profile-kegiatan/${params.profileKegiatanId}`;

  try {
    const { kegiatan, lembaga } = await getKegiatanPublic(
      params.profileKegiatanId,
    );

    const title = kegiatan.name;
    const description =
      kegiatan.description?.trim() ??
      `${kegiatan.name} oleh ${lembaga.name}. Lihat kepanitiaan dan detail kegiatannya di Anmategra.`;
    const image =
      kegiatan.image ||
      kegiatan.background_image ||
      '/images/logo/anmategra-logo-full.png';

    return {
      title,
      description,
      alternates: { canonical: path },
      openGraph: {
        type: 'article',
        url: path,
        title,
        description,
        images: [image],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [image],
      },
    };
  } catch {
    // Sejalan dengan redirect('/404') di komponen halaman.
    return { title: 'Kegiatan tidak ditemukan', robots: { index: false } };
  }
}

const ProfileKegiatan = async ({
  params,
}: {
  params: Promise<{ profileKegiatanId: string }>;
}) => {
  const query = (await params).profileKegiatanId;
  try {
    const { kegiatan, lembaga, daftarLink } = await getKegiatanPublic(query);

    const path = `/profile-kegiatan/${query}`;
    const lembagaPath = `/profile-lembaga/${lembaga.id}`;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Event',
      '@id': `${absoluteUrl(path)}#event`,
      name: kegiatan.name,
      description: kegiatan.description ?? undefined,
      url: absoluteUrl(path),
      startDate: kegiatan.start_date.toISOString(),
      endDate: kegiatan.end_date?.toISOString(),
      // Rich Results menolak `image: null`, jadi selalu ada fallback.
      image: absoluteUrl(
        kegiatan.image ??
          kegiatan.background_image ??
          '/images/logo/anmategra-logo-full.png',
      ),
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      organizer: {
        '@type': 'Organization',
        name: lembaga.name,
        url: absoluteUrl(lembagaPath),
      },
      location: {
        '@type': 'Place',
        name: kegiatan.location ?? ITB_ORGANIZATION.name,
        address: ITB_ADDRESS,
      },
    };

    const breadcrumbJson = breadcrumbJsonLd([
      { name: 'Beranda', path: '/' },
      { name: lembaga.name, path: lembagaPath },
      { name: kegiatan.name, path },
    ]);

    return (
      <>
        <JsonLd data={jsonLd} />
        <JsonLd data={breadcrumbJson} />
        <ProfilKegiatanView
          kegiatanId={query}
          kegiatan={kegiatan}
          lembaga={lembaga}
          daftarLink={daftarLink}
          basePath=""
          ajuanAsosiasi={false}
          participant={[]}
        />
      </>
    );
  } catch (error) {
    redirect('/404');
  }
};

export default ProfileKegiatan;
