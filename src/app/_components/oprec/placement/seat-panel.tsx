'use client';

import { useCallback, useState } from 'react';
import { Button } from '~/components/ui/button';
import { type RouterOutputs, api } from '~/trpc/react';

import { Chip } from './shared';

type Seats = NonNullable<RouterOutputs['oprec']['vacantSeats']>;
type Candidate = Seats['candidates'][number];
type Rejected = Seats['rejected'][number];

const formatScore = (score: number | null) =>
  score === null ? 'Tanpa nilai' : `Nilai ${Math.round(score * 100) / 100}`;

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
          {formatScore(candidate.score)}, pilihan {candidate.rank}, belum
          diterima di divisi lain.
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

function RejectedRow({
  row,
  pending,
  onReconsider,
}: {
  row: Rejected;
  pending: boolean;
  onReconsider: (row: Rejected) => void;
}) {
  const name = row.name ?? 'Tanpa nama';
  const reconsider = useCallback(() => onReconsider(row), [onReconsider, row]);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-400 bg-neutral-50 px-3 py-2 text-sm">
      <span className="min-w-0">
        <span className="font-semibold text-neutral-1000">{name}</span>{' '}
        <span className="text-neutral-700">
          {row.nim}, {formatScore(row.score)}, pilihan {row.rank}
        </span>
      </span>
      <Button
        size="sm"
        variant="dark_blue_outline"
        disabled={pending}
        aria-label={`Pertimbangkan lagi ${name}`}
        onClick={reconsider}
      >
        Pertimbangkan lagi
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

  const reconsider = api.oprec.seatReconsider.useMutation({
    onError: (error) => onError(error.message),
    onSettled: onChanged,
  });
  const { mutate: restore } = reconsider;
  const reconsiderRow = useCallback(
    (row: Rejected) =>
      restore(
        { recruitmentId, choiceId: row.choiceId },
        {
          onSuccess: () =>
            announce(`${row.name ?? 'Pendaftar'} menjadi kandidat lagi.`),
        },
      ),
    [restore, recruitmentId, announce],
  );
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
          {data.rejected.length > 0
            ? 'Belum ada kandidat. Pertimbangkan lagi pendaftar di bawah, atau isi lewat pemindahan atau closerec.'
            : 'Tidak ada kandidat lagi. Isi kursi lewat pemindahan atau closerec.'}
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
      {data.undecided === 0 && data.rejected.length > 0 ? (
        <details open={data.candidates.length === 0}>
          <summary className="cursor-pointer text-sm font-semibold text-neutral-1000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
            Pernah ditolak, tetapi masih memenuhi syarat ({data.rejected.length}
            )
          </summary>
          <ul className="mt-2 grid gap-2">
            {data.rejected.map((row) => (
              <RejectedRow
                key={row.choiceId}
                row={row}
                pending={reconsider.isPending || seats.isFetching}
                onReconsider={reconsiderRow}
              />
            ))}
          </ul>
        </details>
      ) : null}
      {data.notReady > 0 ? (
        <p className="text-sm text-neutral-1000">
          {data.notReady} pendaftar belum selesai dinilai atau diputuskan, jadi
          urutan ini masih bisa berubah.
        </p>
      ) : null}
    </section>
  );
}
