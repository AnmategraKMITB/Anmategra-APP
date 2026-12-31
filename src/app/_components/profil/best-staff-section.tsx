import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import CarouselBestStaff from '~/app/_components/carousel/carousel-best-staff';
import { Button } from '~/components/ui/button';
import { type RouterOutputs } from '~/trpc/react';

type BestStaff = RouterOutputs['lembaga']['getLatestBestStaffLembaga'];

function monthYear(date: string) {
  return new Date(date).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

/** Best staff periode terbaru di halaman profil. Tidak tampil bila kosong. */
export function BestStaffSection({
  bestStaff,
  historiHref,
  isLembaga,
  className,
  headingClassName = 'text-lg font-semibold text-slate-600 sm:text-xl md:text-2xl',
  iconClassName = '!h-4 !w-4 text-slate-600',
}: {
  bestStaff: BestStaff | null;
  /** Tujuan "Lihat Histori"; kosong = tautannya tidak tampil. */
  historiHref?: string;
  isLembaga: boolean;
  /** Jarak luar bagian ini, berbeda di tiap halaman. */
  className: string;
  headingClassName?: string;
  iconClassName?: string;
}) {
  if (!bestStaff) return null;
  return (
    <div className={`${className} flex w-full flex-col gap-12`}>
      <div className="flex w-full flex-col gap-3">
        <div className="flex flex-row items-center justify-between">
          <h2 className={headingClassName}>
            Best Staff Periode {monthYear(bestStaff.start_date)}–
            {monthYear(bestStaff.end_date)}
          </h2>
          {historiHref ? (
            <Button asChild variant="ghost">
              <Link
                href={historiHref}
                className="flex items-center gap-2 text-lg"
              >
                <span>Lihat Histori</span>
                <ChevronRight className={iconClassName} aria-hidden />
              </Link>
            </Button>
          ) : null}
        </div>
        <CarouselBestStaff
          bestStaffList={bestStaff.best_staff_list}
          isLembaga={isLembaga}
        />
      </div>
    </div>
  );
}
