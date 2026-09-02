// PROTOTYPE (throwaway): organogram editor entry page.
import { getServerAuthSession } from '~/server/auth';

import { OrganogramEditor } from './_components/organogram-editor';

export default async function OrganogramPage({
  searchParams,
}: {
  searchParams?: { lembagaId?: string };
}) {
  const session = await getServerAuthSession();
  // Prototype-only: allow ?lembagaId= override so an Admin-granted account
  // (not just the lembaga's own Owner login) can view a specific lembaga's
  // organogram for manual testing. Real access is still enforced server-side
  // by lembagaScopedProcedure on every tRPC call.
  const lembagaId = searchParams?.lembagaId ?? session?.user.lembagaId ?? '';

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
