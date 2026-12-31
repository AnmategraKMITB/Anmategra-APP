import Link from 'next/link';
import { notFound } from 'next/navigation';
import { type ReactNode } from 'react';
import { api } from '~/trpc/server';

import KelolaAdminPanel from './kelola-admin-panel';

/** Area peran yang membuka halaman ini. */
type BasePath = '/lembaga' | '/mahasiswa';

function Shell({
  backHref,
  backLabel,
  title,
  children,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full flex-col items-center px-6">
      <div className="flex w-full max-w-7xl flex-col gap-4 py-6">
        <Link
          href={backHref}
          className="text-sm text-slate-500 hover:underline"
        >
          {backLabel}
        </Link>
        <h1 className="text-xl font-semibold text-slate-600 md:text-2xl">
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}

export async function KelolaAdminLembagaPage({
  lembagaId,
  basePath,
}: {
  lembagaId: string;
  basePath: BasePath;
}) {
  const access = await api.adminGrant.getKelolaAdminAccess({ lembagaId });
  if (!access) notFound();

  return (
    <Shell
      backHref={`${basePath}/profile-lembaga/${lembagaId}`}
      backLabel="← Kembali ke profil lembaga"
      title="Kelola Admin"
    >
      <KelolaAdminPanel mode="lembaga" lembagaId={lembagaId} access={access} />
    </Shell>
  );
}

export async function KelolaAdminKegiatanPage({
  kegiatanId,
  basePath,
}: {
  kegiatanId: string;
  basePath: BasePath;
}) {
  const access = await api.adminGrant.getKelolaAdminAccess({
    eventId: kegiatanId,
  });
  if (!access) notFound();
  const { lembaga } = await api.profile.getKegiatan({ kegiatanId });
  if (!lembaga.id) notFound();

  return (
    <Shell
      backHref={`${basePath}/profile-kegiatan/${kegiatanId}`}
      backLabel="← Kembali ke profil kegiatan"
      title="Kelola Admin Kepanitiaan"
    >
      <KelolaAdminPanel
        mode="kegiatan"
        lembagaId={lembaga.id}
        eventId={kegiatanId}
        access={access}
      />
    </Shell>
  );
}
