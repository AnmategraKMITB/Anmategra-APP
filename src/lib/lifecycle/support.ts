import { type Move, defineLifecycle } from './define';

type SupportStatus =
  | 'Open'
  | 'In Progress'
  | 'Resolved'
  | 'Closed'
  | 'Draft'
  | 'Backlog'
  | 'Reported';

const STATES: readonly SupportStatus[] = [
  'Open',
  'In Progress',
  'Resolved',
  'Closed',
  'Draft',
  'Backlog',
  'Reported',
];

/** Status yang punya kolom di papan laporan, berurutan. */
export const BOARD_STATUSES = [
  'Draft',
  'Reported',
  'In Progress',
  'Resolved',
] as const satisfies readonly SupportStatus[];

export type BoardStatus = (typeof BOARD_STATUSES)[number];

/**
 * Kolom tempat sebuah laporan ditampilkan. Status lama tidak punya kolom:
 * Closed sudah selesai, jadi masuk Resolved; Open dan Backlog masuk Reported
 * supaya tetap terlihat dan bisa dipindahkan maju oleh admin.
 */
export function boardStatusOf(status: string): BoardStatus {
  if (status === 'Closed') return 'Resolved';
  return BOARD_STATUSES.find((known) => known === status) ?? 'Reported';
}

/**
 * Status di papan hanya boleh maju, boleh melompat. Status lama boleh pindah
 * ke mana pun di papan, tetapi tidak ada yang boleh pindah ke status lama.
 */
function forward(from: SupportStatus, to: SupportStatus) {
  const order: readonly SupportStatus[] = BOARD_STATUSES;
  return order.includes(to) && order.indexOf(to) >= order.indexOf(from);
}

export const supportLifecycle = defineLifecycle<SupportStatus>({
  name: 'laporan',
  states: STATES,
  moves: Object.fromEntries(
    STATES.map((from) => [
      from,
      Object.fromEntries(
        STATES.filter((to) => to !== from && forward(from, to)).map((to) => [
          to,
          {} satisfies Move<void>,
        ]),
      ),
    ]),
  ) as Record<SupportStatus, Partial<Record<SupportStatus, Move<void>>>>,
  illegal: (from, to) => ({
    code: 'BAD_REQUEST',
    message: (BOARD_STATUSES as readonly SupportStatus[]).includes(to)
      ? `Tidak dapat mengubah status laporan mundur dari ${from} ke ${to}`
      : `Status laporan ${to} sudah tidak dipakai`,
  }),
});
