import { CalendarIcon } from 'lucide-react';
import { type Session } from 'next-auth';
import Image from 'next/image';
import Link from 'next/link';
import DummyFoto from 'public/images/placeholder/profile-lembaga-kegiatan.png';
import { type ReactNode } from 'react';
import { RaporBreadcrumb } from '~/app/_components/breadcrumb';
import KelolaAdminButton from '~/app/_components/kelola-admin/kelola-admin-button';
import ProfileAnggotaComp from '~/app/_components/profile-kegiatan/profil-kegiatan-comp';
import { Badge } from '~/components/ui/badge';
import { Card } from '~/components/ui/card';
import { type RouterOutputs } from '~/trpc/react';

import { KepanitiaanTerbaru } from './kepanitiaan-terbaru';

type Profil = RouterOutputs['profile']['getLembagaPublic'];

function breadcrumb(lembagaId: string) {
  return [
    { label: 'Beranda', href: '/' },
    { label: 'Profil Lembaga', href: `/profile-lembaga/${lembagaId}` },
  ];
}

/** Profil lembaga untuk mahasiswa dan pengunjung publik. */
export function ProfilLembagaView({
  lembagaId,
  lembagaData,
  newestEvent,
  highlightedEvent,
  basePath,
  anggota,
  session,
  kelolaAdminHref,
  children,
}: {
  lembagaId: string;
  lembagaData: Profil['lembagaData'];
  newestEvent: Profil['newestEvent'];
  highlightedEvent: Profil['highlightedEvent'];
  /** Awalan tautan kegiatan yang disorot. */
  basePath: '' | '/mahasiswa';
  /** Kosong di halaman publik: daftar anggota hanya untuk yang sudah masuk. */
  anggota: RouterOutputs['profile']['getLembaga']['anggota'];
  session?: Session | null;
  kelolaAdminHref?: string;
  /** Bagian khusus mahasiswa: pengumuman dan best staff. */
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen w-full flex-col items-center px-[14px] pt-24 sm:pt-10">
      <div className="flex w-full max-w-7xl flex-col gap-4 py-6">
        <div className="flex flex-col">
          <h1 className="text-2xl font-semibold text-slate-600">
            {lembagaData.name}
          </h1>
          <RaporBreadcrumb items={breadcrumb(lembagaId)} />
        </div>
        <div className="flex w-full items-center justify-center gap-6 sm:py-12">
          <Image
            src={lembagaData.users.image ?? DummyFoto}
            alt={lembagaData.name}
            width={200}
            height={100}
            className="h-32 w-32 rounded-full object-cover md:h-48 md:w-48"
          />
          <article className="space-y-1">
            <p className="text-xl font-semibold text-slate-600 sm:text-2xl md:text-3xl">
              {lembagaData.name}
            </p>
            <p className="text-sm text-slate-400 sm:text-lg md:text-xl">
              {lembagaData.description}
            </p>
          </article>
        </div>

        {highlightedEvent && (
          <Link href={`${basePath}/profile-kegiatan/${highlightedEvent.id}`}>
            <div className="space-y-4 pb-12">
              <h5 className="text-lg font-semibold text-slate-600 sm:text-xl md:text-2xl">
                Highlighted Event
              </h5>
              <Card className="flex flex-col items-start gap-4 overflow-hidden p-4 transition-all hover:shadow-md sm:flex-row sm:items-center sm:gap-6 sm:p-6">
                <Image
                  src={highlightedEvent.image ?? DummyFoto}
                  alt={highlightedEvent.name}
                  className="h-[160px] w-full flex-shrink-0 object-cover sm:h-full sm:w-[220px] md:w-[260px]"
                  width={260}
                  height={160}
                />
                <div className="w-full space-y-2">
                  <Badge className="space-x-2 rounded-full bg-Blue-Dark py-1">
                    <Image
                      src={lembagaData.users.image ?? DummyFoto}
                      alt={lembagaData.name}
                      width={20}
                      height={20}
                      className="rounded-full object-cover"
                    />
                    <p className="text-xs">{lembagaData.name}</p>
                  </Badge>
                  <p className="line-clamp-2 text-lg font-semibold leading-tight text-Blue-Dark sm:text-xl">
                    {highlightedEvent.name}
                  </p>
                  <p className="line-clamp-3 text-sm leading-snug text-neutral-1000 sm:text-base">
                    {highlightedEvent.description}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-Regent-Gray sm:text-sm">
                    <CalendarIcon className="h-4 w-4" />
                    {highlightedEvent.start_date.toDateString()} -{' '}
                    {highlightedEvent.end_date?.toDateString()}
                  </div>
                </div>
              </Card>
            </div>
          </Link>
        )}

        {children}

        <KepanitiaanTerbaru
          events={newestEvent}
          className="space-y-4 sm:pb-12"
        />

        <ProfileAnggotaComp
          anggota={anggota}
          session={session}
          kegiatanLembagaId={lembagaId}
          raporVisible={lembagaData.raporVisible}
          isKegiatan={false}
        />
        {kelolaAdminHref ? (
          <KelolaAdminButton href={kelolaAdminHref} lembagaId={lembagaId} />
        ) : null}
      </div>
    </div>
  );
}
