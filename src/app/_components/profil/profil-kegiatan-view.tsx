import { type Session } from 'next-auth';
import Link from 'next/link';
import { type ReactNode } from 'react';
import { RaporBreadcrumb } from '~/app/_components/breadcrumb';
import KelolaAdminButton from '~/app/_components/kelola-admin/kelola-admin-button';
import { EventHeader } from '~/app/_components/placeholder/event-header';
import { PenyelenggaraCard } from '~/app/_components/placeholder/penyelenggara-card';
import { OrganogramDialog } from '~/app/_components/profile-kegiatan/organogram-dialog';
import ProfileAnggotaComp from '~/app/_components/profile-kegiatan/profil-kegiatan-comp';
import { type RouterOutputs } from '~/trpc/react';

type Profil = RouterOutputs['profile']['getKegiatanPublic'];

function breadcrumb(profilHref: string) {
  return [
    { label: 'Beranda', href: '/' },
    { label: 'Profil Kegiatan', href: profilHref },
  ];
}

/** Profil kegiatan untuk mahasiswa dan pengunjung publik. */
export function ProfilKegiatanView({
  kegiatanId,
  kegiatan,
  lembaga,
  daftarLink,
  basePath,
  ajuanAsosiasi,
  participant,
  session,
  kelolaAdminHref,
  children,
}: {
  kegiatanId: string;
  kegiatan: Profil['kegiatan'];
  lembaga: Profil['lembaga'];
  daftarLink: Profil['daftarLink'];
  basePath: '' | '/mahasiswa';
  /** Apakah tombol ajukan asosiasi tampil. */
  ajuanAsosiasi: boolean;
  /** Kosong di halaman publik: daftar panitia hanya untuk yang sudah masuk. */
  participant: RouterOutputs['profile']['getKegiatan']['participant'];
  session?: Session | null;
  kelolaAdminHref?: string;
  /** Bagian khusus mahasiswa: pengumuman dan best staff. */
  children?: ReactNode;
}) {
  return (
    <div className="px-4 sm:px-6 lg:px-8">
      <div className="flex min-h-screen w-full flex-col items-center">
        <div className="w-full max-w-6xl rounded-none bg-slate-50 py-6 sm:rounded-xl">
          <div className="mb-4 px-1 sm:px-2">
            <h1 className="text-2xl font-semibold text-slate-600">
              {kegiatan.name}
            </h1>
            <RaporBreadcrumb
              items={breadcrumb(`${basePath}/profile-kegiatan/${kegiatanId}`)}
            />
          </div>
          <EventHeader
            title={kegiatan.name}
            organizer={lembaga.name}
            backgroundImage={
              kegiatan.background_image ??
              '/images/placeholder/banner-lembaga-kegiatan.png'
            }
            logoImage={
              kegiatan.image ??
              '/images/placeholder/profile-lembaga-kegiatan.png'
            }
            eventId={kegiatan.id}
            ajuanAsosiasi={ajuanAsosiasi}
            linkDaftar={daftarLink}
            session={session}
          />
          <article className="mb-8 mt-6 sm:mt-8">
            <h2 className="mb-3 text-lg font-semibold text-slate-600 sm:text-xl md:text-2xl">
              Deskripsi Kegiatan
            </h2>
            <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm leading-relaxed text-neutral-800 sm:px-6 sm:py-4 sm:text-base">
              {kegiatan.description?.trim()
                ? kegiatan.description
                : 'Belum ada deskripsi untuk kegiatan ini.'}
            </div>
          </article>

          {/* Organogram Section */}
          {kegiatan.is_organogram && kegiatan.organogram_image && (
            <div className="mb-8 mt-6 sm:mt-8">
              <h2 className="mb-3 text-lg font-semibold text-slate-600 sm:text-xl md:text-2xl">
                Organogram
              </h2>
              <OrganogramDialog
                organogramImage={kegiatan.organogram_image}
                eventName={kegiatan.name}
              />
            </div>
          )}

          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-600 sm:text-xl md:text-2xl">
              Penyelenggara
            </h2>
          </div>
          <Link href={`${basePath}/profile-lembaga/${lembaga.id}`}>
            <PenyelenggaraCard
              title={lembaga.name}
              category={lembaga.type ?? 'Tidak ada kategori'}
              logo={
                lembaga.image ??
                '/images/placeholder/profile-lembaga-kegiatan.png'
              }
            />
          </Link>

          {children}

          <div className="mt-4">
            <ProfileAnggotaComp
              anggota={participant}
              session={session}
              kegiatanLembagaId={kegiatanId}
              raporVisible={kegiatan.rapor_visible}
              isKegiatan={true}
            />
          </div>
          {kelolaAdminHref ? (
            <div className="mt-4">
              <KelolaAdminButton href={kelolaAdminHref} eventId={kegiatanId} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
