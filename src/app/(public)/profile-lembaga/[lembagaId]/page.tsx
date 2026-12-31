import { type Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { JsonLd } from '~/app/_components/json-ld';
import { ProfilLembagaView } from '~/app/_components/profil/profil-lembaga-view';
import {
  ITB_ADDRESS,
  ITB_ORGANIZATION,
  absoluteUrl,
  breadcrumbJsonLd,
  lembagaAlternateNames,
} from '~/lib/seo';
import { api } from '~/trpc/server';

// Dipakai generateMetadata dan halaman; cache() membuat query-nya cukup jalan sekali per request.
const getLembagaPublic = cache((lembagaId: string) =>
  api.profile.getLembagaPublic({ lembagaId }),
);

export async function generateMetadata(props: {
  params: Promise<{ lembagaId: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const path = `/profile-lembaga/${params.lembagaId}`;

  try {
    const { lembagaData } = await getLembagaPublic(params.lembagaId);

    const title = lembagaData.name;
    const description =
      lembagaData.description?.trim() ??
      `Profil ${lembagaData.name} di Anmategra: anggota, kepanitiaan, dan kegiatan lembaga kemahasiswaan KM ITB.`;
    const image =
      lembagaData.users.image || '/images/logo/anmategra-logo-full.png';

    return {
      title,
      description,
      alternates: { canonical: path },
      openGraph: {
        type: 'profile',
        url: path,
        title,
        description,
        images: [image],
      },
      twitter: { card: 'summary', title, description, images: [image] },
    };
  } catch {
    // Halaman ini redirect ke /404 kalau lembaga tidak ada. Tanpa catch,
    // generateMetadata melempar duluan dan yang muncul error page, bukan 404.
    return { title: 'Lembaga tidak ditemukan', robots: { index: false } };
  }
}

const DetailLembagaPage = async ({
  params,
}: {
  params: Promise<{ lembagaId: string }>;
}) => {
  try {
    const lembagaId = (await params).lembagaId;
    const { lembagaData, newestEvent, highlightedEvent } =
      await getLembagaPublic(lembagaId);

    const path = `/profile-lembaga/${lembagaId}`;

    const alternateNames = lembagaAlternateNames(lembagaData.name);

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': `${absoluteUrl(path)}#organization`,
      name: lembagaData.name,
      alternateName: alternateNames.length ? alternateNames : undefined,
      description: lembagaData.description ?? undefined,
      url: absoluteUrl(path),
      logo: lembagaData.users.image ?? undefined,
      image: lembagaData.users.image ?? undefined,
      foundingDate: lembagaData.foundingDate?.toISOString().slice(0, 10),
      parentOrganization: ITB_ORGANIZATION,
      address: ITB_ADDRESS,
    };

    const breadcrumbJson = breadcrumbJsonLd([
      { name: 'Beranda', path: '/' },
      { name: lembagaData.name, path },
    ]);

    return (
      <>
        <JsonLd data={jsonLd} />
        <JsonLd data={breadcrumbJson} />
        <ProfilLembagaView
          lembagaId={lembagaId}
          lembagaData={lembagaData}
          newestEvent={newestEvent}
          highlightedEvent={highlightedEvent}
          basePath=""
          anggota={[]}
        />
      </>
    );
  } catch (error) {
    redirect('/404');
  }
};

export default DetailLembagaPage;
