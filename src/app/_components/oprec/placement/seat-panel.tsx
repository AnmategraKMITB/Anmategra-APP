'use client';

import { useCallback, useState } from 'react';
import { Button } from '~/components/ui/button';
import { type RouterOutputs, api } from '~/trpc/react';

import { Chip } from './shared';

type Seats = NonNullable<RouterOutputs['oprec']['vacantSeats']>;
type Candidate = Seats['candidates'][number];

function CandidateRow({
  candidate,
  pending,
  onAccept,
}: {
  candidate: Candidate;
  pending: boolean;
  onAccept: (candidate: Candidate) => void;
}) {
  const name = candidate.name ?? 'Tanpa nama';
  const accept = useCallback(() => onAccept(candidate), [onAccept, candidate]);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-400 bg-neutral-50 px-3 py-2">
      <div className="min-w-0 text-sm">
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-neutral-1000">{name}</span>
          <span className="text-neutral-700">{candidate.nim}</span>
          <Chip tone="warning">Cadangan {candidate.position}</Chip>
          {candidate.tied ? (
            <Chip tone="muted" title="Nilainya sama dengan kandidat lain">
              seri
            </Chip>
          ) : null}
        </p>
        <p className="text-neutral-700">
          {candidate.score === null
            ? 'Tanpa nilai'
            : `Nilai ${Math.round(candidate.score * 100) / 100}`}
          , pilihan {candidate.rank}, belum diterima di divisi lain.
        </p>
        {candidate.higherReserves.length > 0 ? (
          <p className="text-neutral-1000">
            Juga cadangan di pilihan yang lebih tinggi:{' '}
            {candidate.higherReserves.join(', ')}.
          </p>
        ) : null}
      </div>
      <Button
        size="sm"
        disabled={pending}
        aria-label={`Terima ${name}`}
        onClick={accept}
      >
        Terima
      </Button>
    </li>
  );
}

/** Kursi kosong satu divisi dan cadangan yang bisa langsung diterima. */
export function SeatPanel({
  recruitmentId,
  divisionId,
  announce,
  onError,
  onChanged,
}: {
  recruitmentId: string;
  divisionId: string;
  announce: (message: string) => void;
  onError: (message: string) => void;
  onChanged: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const seats = api.oprec.vacantSeats.useQuery({ recruitmentId, divisionId });
  const fill = api.oprec.seatFill.useMutation({
    onError: (error) => onError(error.message),
    onSettled: onChanged,
  });

  const { mutate } = fill;
  const data = seats.data;
  const label = data?.label ?? '';
  const accept = useCallback(
    (candidate: Candidate) =>
      mutate(
        { recruitmentId, choiceId: candidate.choiceId },
        {
          onSuccess: () =>
            announce(`${candidate.name ?? 'Pendaftar'} diterima di ${label}.`),
        },
      ),
    [mutate, recruitmentId, announce, label],
  );
  const toggle = useCallback(() => setShowAll((open) => !open), []);
  if (!data) return null;

  const shown = showAll ? data.candidates : data.candidates.slice(0, 1);
  const others = data.candidates.length - 1;

  return (
    <section
      aria-label={`Kursi kosong ${data.label}`}
      className="mt-4 grid gap-3 rounded-[20px] border border-neutral-400 bg-warning-light p-4"
    >
      <h2 className="text-base font-semibold text-neutral-1000">
        {data.label} masih kurang {data.remaining} orang
      </h2>
      {!data.suggests ? (
        <p className="text-sm text-neutral-1000">
          Oprec ini tidak memakai nilai, jadi tidak ada kandidat yang
          disarankan.
        </p>
      ) : data.undecided > 0 ? (
        <p className="text-sm text-neutral-1000">
          Putuskan dulu {data.undecided} pilihan yang lolos di tabel bawah.
          Kandidat berikutnya muncul setelah semuanya diputuskan.
        </p>
      ) : data.candidates.length === 0 ? (
        <p className="text-sm text-neutral-1000">
          Tidak ada kandidat lagi. Isi kursi lewat pemindahan atau closerec.
        </p>
      ) : (
        <>
          <p className="text-sm text-neutral-1000">Kandidat berikutnya:</p>
          <ul className="grid gap-2">
            {shown.map((candidate) => (
              <CandidateRow
                key={candidate.choiceId}
                candidate={candidate}
                pending={fill.isPending || seats.isFetching}
                onAccept={accept}
              />
            ))}
          </ul>
          {others > 0 ? (
            <div>
              <Button
                size="sm"
                variant="dark_blue_outline"
                aria-expanded={showAll}
                onClick={toggle}
              >
                {showAll
                  ? 'Sembunyikan kandidat lain'
                  : `Lihat ${others} kandidat lain`}
              </Button>
            </div>
          ) : null}
        </>
      )}
      {data.notReady > 0 ? (
        <p className="text-sm text-neutral-1000">
          {data.notReady} pendaftar belum selesai dinilai atau diputuskan, jadi
          urutan ini masih bisa berubah.
        </p>
      ) : null}
    </section>
  );
}
