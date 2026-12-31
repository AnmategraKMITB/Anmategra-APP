import { useCallback, useId, useState } from 'react';
import type { JSX } from 'react';
import { Button } from '~/components/ui/button';
import { Checkbox } from '~/components/ui/checkbox';
import { Label } from '~/components/ui/label';
import type { ImportAssessor } from '~/server/api/routers/organization/import-plan';

export type ImportPerson = {
  userId: string;
  name: string | null;
  nim: number | null;
};

/**
 * Langkah terakhir sebelum impor: siapa saja yang mendapat hak menilai oprec.
 * Impor baru bisa dijalankan setelah daftarnya dinyatakan sudah diperiksa.
 */
export function ImportReview({
  assessors,
  people,
  rankLabels,
  submitting,
  onBack,
  onConfirm,
}: {
  assessors: ImportAssessor[];
  people: ImportPerson[];
  rankLabels: Record<string, string>;
  submitting: boolean;
  onBack: () => void;
  onConfirm: () => void;
}): JSX.Element {
  const checkId = useId();
  const [checked, setChecked] = useState(false);
  const toggle = useCallback(
    (value: boolean | 'indeterminate') => setChecked(value === true),
    [],
  );
  const personOf = new Map(people.map((row) => [row.userId, row]));
  const count = new Set(assessors.map((row) => row.userId)).size;
  const units = [...new Set(assessors.map((row) => row.unitName))];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-auto p-4">
        <div>
          <h3 className="text-base font-semibold text-neutral-1000">
            Periksa sebelum mengimpor
          </h3>
          <p className="mt-1 text-sm text-neutral-700">
            {count === 0
              ? 'Tidak ada yang mendapat hak menilai, karena semua jabatan ber-rank Staf. Bila ada ketua atau kepala, kembali dan ubah rank-nya.'
              : `${count} orang ini dapat menilai dan memutuskan pendaftar oprec di bagiannya. Bila ada yang keliru, kembali dan ubah rank-nya menjadi Staf.`}
          </p>
        </div>
        {units.map((unit) => (
          <section key={unit} aria-label={unit}>
            <h4 className="text-sm font-semibold text-neutral-1000">{unit}</h4>
            <ul className="mt-1 divide-y divide-neutral-400 rounded-[8px] border border-neutral-400">
              {assessors
                .filter((row) => row.unitName === unit)
                .map((row) => {
                  const person = personOf.get(row.userId);
                  return (
                    <li
                      key={`${row.positionKey}-${row.userId}`}
                      className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="font-semibold text-neutral-1000">
                          {person?.name ?? 'Tanpa nama'}
                        </span>{' '}
                        <span className="tabular-nums text-neutral-700">
                          {person?.nim}
                        </span>
                      </span>
                      <span className="text-neutral-700">
                        {row.title}, {rankLabels[row.rank] ?? row.rank}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </div>

      <div className="border-t border-neutral-400 p-4">
        <div className="flex items-center gap-2">
          <Checkbox id={checkId} checked={checked} onCheckedChange={toggle} />
          <Label htmlFor={checkId}>Saya sudah memeriksa daftar ini</Label>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button
            variant="dark_blue_outline"
            onClick={onBack}
            disabled={submitting}
          >
            Kembali
          </Button>
          <Button
            variant="light_blue"
            onClick={onConfirm}
            disabled={!checked || submitting}
          >
            {submitting ? 'Mengimpor' : 'Impor sekarang'}
          </Button>
        </div>
      </div>
    </div>
  );
}
