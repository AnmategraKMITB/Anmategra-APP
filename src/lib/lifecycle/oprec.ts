import { defineLifecycle } from './define';

export type OprecStatus = 'draft' | 'open' | 'closed';
type FormStatus = 'Draft' | 'Published' | 'Closed';

type OprecCtx = {
  openProblems: string[];
  applications: number;
  placementState: 'berjalan' | 'masa_banding' | 'final';
};

const open = {
  when: 'penempatan berjalan dan pengaturan lengkap',
  guard: readyToOpen,
};
const backToDraft = {
  when: 'belum ada pendaftar dan penempatan berjalan',
  guard: untouched,
};

/**
 * Status oprec. Membuka mensyaratkan pengaturan lengkap (`openProblems` dari
 * `oprecOpenProblems`); kembali ke draf mensyaratkan belum ada pendaftar.
 * Keduanya hanya sah selama penempatan `berjalan`, supaya pendaftar baru tidak
 * masuk setelah keputusan awal selesai. Draf tidak bisa langsung ditutup.
 * Status form yang terikat bergerak bersama lewat `formStatusForOprec` dan
 * `oprecStatusForForm`.
 */
export const oprecLifecycle = defineLifecycle<OprecStatus, OprecCtx>({
  name: 'oprec',
  states: ['draft', 'open', 'closed'],
  moves: {
    draft: { open: open },
    open: { draft: backToDraft, closed: {} },
    closed: { open: open, draft: backToDraft },
  },
  illegal: (from, to) => ({
    code: 'BAD_REQUEST',
    message: `Status oprec tidak dapat diubah dari ${from} ke ${to}.`,
  }),
});

function readyToOpen(ctx: OprecCtx) {
  if (ctx.placementState !== 'berjalan') {
    return {
      code: 'CONFLICT',
      message:
        'Pendaftaran hanya bisa dibuka saat penempatan berjalan. Di tab Penempatan, kembalikan dulu ke berjalan. Bila hasil sudah dirilis, tarik rilisnya lebih dulu di tab Hasil.',
    } as const;
  }
  const [problem] = ctx.openProblems;
  return problem ? ({ code: 'CONFLICT', message: problem } as const) : null;
}

function untouched(ctx: OprecCtx) {
  if (ctx.applications > 0) {
    return {
      code: 'CONFLICT',
      message: 'Oprec yang sudah punya pendaftar tidak bisa kembali ke draf.',
    } as const;
  }
  // Draf tanpa pendaftar mengunci penempatan, jadi masa banding dan final
  // tidak akan bisa dikembalikan lagi.
  return ctx.placementState === 'berjalan'
    ? null
    : ({
        code: 'CONFLICT',
        message:
          'Kembalikan penempatan ke berjalan sebelum mengembalikan oprec ke draf.',
      } as const);
}

export function formStatusForOprec(status: OprecStatus): FormStatus {
  return status === 'open'
    ? 'Published'
    : status === 'closed'
      ? 'Closed'
      : 'Draft';
}

export function oprecStatusForForm(status: FormStatus): OprecStatus {
  return status === 'Published'
    ? 'open'
    : status === 'Closed'
      ? 'closed'
      : 'draft';
}
