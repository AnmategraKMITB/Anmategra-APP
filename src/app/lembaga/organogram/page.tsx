// PROTOTYPE (throwaway): organogram editor entry page.
import { getServerAuthSession } from '~/server/auth';

import { OrganogramEditor } from './_components/organogram-editor';

export default async function OrganogramPage() {
  const session = await getServerAuthSession();
  const lembagaId = session?.user.lembagaId ?? '';

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-1 text-2xl font-semibold">Organogram Editor (Prototype)</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Throwaway prototype — struktur organisasi lembaga: drag untuk reparent,
        tombol ↑/↓ untuk reorder antar sibling, klik node untuk assign anggota.
      </p>
      <OrganogramEditor lembagaId={lembagaId} />
    </main>
  );
}
