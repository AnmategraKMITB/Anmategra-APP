export type VacancyRow = {
  id: string;
  label: string;
  /** Sisa kuota; null = tanpa batas. */
  remaining: number | null;
};

/** Divisi yang masih kekurangan orang. Hanya memperingatkan, tidak memblokir. */
export function VacancyNote({
  rows,
  intro = 'Masih ada kursi kosong',
  outro,
}: {
  rows: VacancyRow[];
  intro?: string;
  outro?: string;
}) {
  const short = rows.filter((row) => (row.remaining ?? 0) > 0);
  if (short.length === 0) return null;
  return (
    <div className="rounded-xl bg-warning-light px-3 py-2 text-sm text-neutral-1000">
      <p className="font-semibold">{intro}</p>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {short.map((row) => (
          <li key={row.id}>
            {row.label}: kurang {row.remaining} orang
          </li>
        ))}
      </ul>
      {outro ? <p className="mt-1">{outro}</p> : null}
    </div>
  );
}
