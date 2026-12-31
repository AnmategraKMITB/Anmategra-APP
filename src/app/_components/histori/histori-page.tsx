import { Plus } from 'lucide-react';
import { type ReactNode } from 'react';
import BestStaffForm from '~/app/lembaga/_components/best-staff-form';
import HistoriBestStaffContent from '~/app/lembaga/_components/histori-best-staff-content';
import { Button } from '~/components/ui/button';
import { api } from '~/trpc/server';

import { HistoriBreadCrumb } from './histori-breadcrumb';

function breadcrumb(profileLabel: string, profileHref: string) {
  return [
    { label: 'Beranda', href: '/' },
    { label: profileLabel, href: profileHref },
    { label: 'Histori Best Staff', href: `${profileHref}/histori` },
  ];
}

function Shell({
  title,
  profileLabel,
  profileHref,
  children,
}: {
  title: string;
  profileLabel: string;
  profileHref: string;
  /** Tombol di kanan judul, lalu isi halaman. */
  children: [ReactNode, ReactNode];
}) {
  const [action, content] = children;
  return (
    <div className="flex h-screen w-full flex-col items-center overflow-y-hidden">
      <div className="flex w-full max-w-7xl flex-col gap-6 px-9 py-[68px]">
        <div className="flex w-full items-start justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="text-[32px] font-semibold">{title}</h1>
            <HistoriBreadCrumb items={breadcrumb(profileLabel, profileHref)} />
          </div>
          {action}
        </div>
        {content}
      </div>
    </div>
  );
}

function TambahPeriode({
  lembagaId,
  eventId,
}: {
  lembagaId?: string;
  eventId?: string;
}) {
  return (
    <BestStaffForm
      mode="add"
      lembagaId={lembagaId}
      eventId={eventId}
      trigger={
        <Button variant="dark_blue" className="gap-2 rounded-xl px-4 py-3">
          <Plus className="h-5 w-5" />
          <span className="text-base font-semibold">Tambah Periode</span>
        </Button>
      }
    />
  );
}

/** Histori best staff sebuah lembaga. `canEdit` membuka tambah, ubah, dan hapus. */
export async function HistoriLembagaPage({
  lembagaId,
  basePath,
  profileLabel,
  canEdit,
}: {
  lembagaId: string;
  basePath: '/lembaga' | '/mahasiswa';
  /** Nama tautan profil di breadcrumb. Bawaan: nama lembaganya. */
  profileLabel?: string;
  canEdit: boolean;
}) {
  const historyData = await api.lembaga.getAllHistoryBestStaffLembaga({
    lembaga_id: lembagaId,
  });
  const { lembagaData } = await api.profile.getLembaga({ lembagaId });

  return (
    <Shell
      title={lembagaData.name}
      profileLabel={profileLabel ?? lembagaData.name}
      profileHref={`${basePath}/profile-lembaga/${lembagaId}`}
    >
      {canEdit ? <TambahPeriode lembagaId={lembagaId} /> : null}
      <HistoriBestStaffContent
        isKegiatan={false}
        lembagaId={lembagaId}
        initialData={historyData}
        isReadOnly={!canEdit}
      />
    </Shell>
  );
}

/** Histori best staff sebuah kegiatan. `canEdit` membuka tambah, ubah, dan hapus. */
export async function HistoriKegiatanPage({
  kegiatanId,
  lembagaId,
  basePath,
  profileLabel,
  canEdit,
}: {
  kegiatanId: string;
  /** Lembaga yang sedang masuk; dipakai formulir ubah. */
  lembagaId?: string;
  basePath: '/lembaga' | '/mahasiswa';
  profileLabel: string;
  canEdit: boolean;
}) {
  const historyData = await api.lembaga.getAllHistoryBestStaffKegiatan({
    event_id: kegiatanId,
  });
  const kegiatanInfo = await api.event.getByID({ id: kegiatanId });

  return (
    <Shell
      title={kegiatanInfo?.name ?? 'Kegiatan'}
      profileLabel={profileLabel}
      profileHref={`${basePath}/profile-kegiatan/${kegiatanId}`}
    >
      {canEdit ? (
        <TambahPeriode lembagaId={lembagaId} eventId={kegiatanId} />
      ) : null}
      <HistoriBestStaffContent
        isKegiatan={true}
        lembagaId={lembagaId}
        kegiatanId={kegiatanId}
        initialData={historyData}
        isReadOnly={!canEdit}
      />
    </Shell>
  );
}
