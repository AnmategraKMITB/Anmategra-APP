import Link from 'next/link';
import { KepanitiaanCard } from '~/app/_components/card/kepanitiaan-card';
import { type Kepanitiaan } from '~/types/kepanitiaan';

/** Kegiatan terbaru sebuah lembaga di halaman profilnya. */
export function KepanitiaanTerbaru({
  events,
  className = 'space-y-4',
}: {
  events: Kepanitiaan[];
  className?: string;
}) {
  return (
    <div className={className}>
      <h5 className="text-lg font-semibold text-slate-600 sm:text-xl md:text-2xl">
        Kepanitiaan Terbaru
      </h5>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {events.length > 0 ? (
          events.map((item) => (
            <Link href={`/profile-kegiatan/${item.id}`} key={item.id}>
              <KepanitiaanCard kepanitiaan={item} />
            </Link>
          ))
        ) : (
          <p className="text-slate-600">Belum ada kepanitiaan</p>
        )}
      </div>
    </div>
  );
}
