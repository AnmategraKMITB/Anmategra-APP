// Library Import
import Link from 'next/link';
import { redirect } from 'next/navigation';
import React from 'react';
import { RaporBreadcrumb } from '~/app/_components/breadcrumb';
import KelolaAdminButton from '~/app/_components/kelola-admin/kelola-admin-button';
// Components Import
import { EventHeader } from '~/app/_components/placeholder/event-header';
import { PenyelenggaraCard } from '~/app/_components/placeholder/penyelenggara-card';
import { BestStaffSection } from '~/app/_components/profil/best-staff-section';
import { OrganogramDialog } from '~/app/_components/profile-kegiatan/organogram-dialog';
import ProfileAnggotaComp from '~/app/_components/profile-kegiatan/profil-kegiatan-comp';
import { getServerAuthSession } from '~/server/auth';
import { type RouterOutputs } from '~/trpc/react';
import { api } from '~/trpc/server';

const ProfileKegiatan = async ({
  params,
}: {
  params: Promise<{ profileKegiatanId: string }>;
}) => {
  try {
    const query = (await params).profileKegiatanId;
    const { kegiatan, lembaga, participant } = await api.profile.getKegiatan({
      kegiatanId: query,
    });
    const session = await getServerAuthSession();
    const is_user_owner = session?.user?.lembagaId === lembaga?.id;

    let latestBestStaff:
      RouterOutputs['lembaga']['getLatestBestStaffLembaga'] | null = null;
    try {
      latestBestStaff = await api.lembaga.getLatestBestStaffKegiatan({
        event_id: query,
      });
    } catch (error) {
      // console.log('No best staff data available for kegiatan:', query, error);
    }

    return (
      <div className="flex min-h-screen w-full flex-col items-center px-6">
        <div className="w-full max-w-7xl bg-slate-50 py-6">
          <div className="mb-4">
            <h1 className="text-xl font-semibold text-slate-600 md:text-2xl">
              {kegiatan?.name}
            </h1>
            <RaporBreadcrumb
              items={[
                { label: 'Beranda', href: '/' },
                {
                  label: 'Profil Kegiatan',
                  href: `/profile-kegiatan/${query}`,
                },
              ]}
            />
          </div>
          <EventHeader
            title={kegiatan?.name ?? 'null'}
            organizer={lembaga?.name ?? 'null'}
            backgroundImage={
              kegiatan?.background_image ??
              '/images/placeholder/banner-lembaga-kegiatan.png'
            }
            logoImage={
              kegiatan?.image ??
              '/images/placeholder/profile-lembaga-kegiatan.png'
            }
            eventId={kegiatan?.id ?? ''}
            ajuanAsosiasi={Boolean(kegiatan?.id)}
            session={session}
          />
          <div className="mb-8">
            <h2 className="mb-3 text-xl font-semibold text-slate-600 md:text-2xl">
              Deskripsi Kegiatan
            </h2>
            <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm leading-relaxed text-neutral-800 md:px-6 md:py-4 md:text-base">
              {kegiatan?.description?.trim()
                ? kegiatan.description
                : 'Belum ada deskripsi untuk kegiatan ini.'}
            </div>
          </div>

          {/* Organogram Section */}
          {kegiatan?.is_organogram && kegiatan?.organogram_image && (
            <div className="mb-8">
              <h2 className="mb-3 text-xl font-semibold text-slate-600 md:text-2xl">
                Organogram
              </h2>
              <OrganogramDialog
                organogramImage={kegiatan.organogram_image}
                eventName={kegiatan.name ?? ''}
              />
            </div>
          )}

          <div className="mb-8">
            <h2 className="mb-3 text-xl font-semibold text-slate-600 md:text-2xl">
              Penyelenggara
            </h2>
            <Link href={`/profile-lembaga/${lembaga?.id}`}>
              <PenyelenggaraCard
                title={lembaga?.name ?? 'Tidak ada nama'}
                category={lembaga?.type ?? 'Tidak ada kategori'}
                logo={
                  lembaga?.image ??
                  '/images/placeholder/profile-lembaga-kegiatan.png'
                }
              />
            </Link>
          </div>

          <BestStaffSection
            bestStaff={latestBestStaff}
            historiHref={
              is_user_owner
                ? `/lembaga/profile-kegiatan/${query}/histori`
                : undefined
            }
            isLembaga={true}
            className="mb-8"
            headingClassName="text-2xl font-semibold text-[##141718]"
          />

          <ProfileAnggotaComp
            anggota={participant ?? []}
            session={session}
            kegiatanLembagaId={query ?? ''}
            raporVisible={kegiatan?.rapor_visible ?? false}
            isKegiatan={true}
          />
          <KelolaAdminButton
            href={`/lembaga/profile-kegiatan/${query}/kelola-admin`}
            eventId={query}
          />
        </div>
      </div>
    );
  } catch (error) {
    redirect('/404');
  }
};

export default ProfileKegiatan;
