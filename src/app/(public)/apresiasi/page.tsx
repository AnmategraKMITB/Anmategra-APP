import { type Metadata } from 'next';
import Image from 'next/image';

import { KEPENGURUSAN, type Orang } from './kepengurusan';

export const metadata: Metadata = {
  title: 'Apresiasi Pengurus',
  robots: { index: false },
};

/** Contoh: "Teknik Informatika 2023". */
const asal = ({ jurusan, angkatan }: Orang) =>
  jurusan && angkatan ? `${jurusan} ${angkatan}` : 'Jurusan belum diisi';

const idTahun = (tahun: string) => `tahun-${tahun.replace('/', '-')}`;

function Pimpinan({ orang }: { orang: Orang }) {
  const inisial = orang.nama
    .split(' ')
    .filter((k) => !k.endsWith('.'))
    .slice(0, 2)
    .map((k) => k[0])
    .join('');
  return (
    <li className="w-full max-w-[220px]">
      <div className="relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-xl bg-primary-200 text-5xl font-medium text-primary-400">
        {orang.foto ? (
          <Image
            src={orang.foto}
            alt={`Foto ${orang.nama}`}
            fill
            className="object-cover"
          />
        ) : (
          <span aria-hidden>{inisial}</span>
        )}
      </div>
      <p className="mt-3 font-semibold leading-snug text-primary-900">
        {orang.nama}
      </p>
      <p className="text-sm text-neutral-800">{orang.jabatan}</p>
      <p className="text-sm tabular-nums text-neutral-700">{asal(orang)}</p>
    </li>
  );
}

export default function ApresiasiPage() {
  return (
    <main className="py-12 sm:py-16">
      <h1 className="max-w-2xl text-balance text-4xl font-semibold tracking-tight text-Blue-Dark sm:text-5xl">
        Orang-orang di balik Anmategra
      </h1>
      <p className="mt-4 max-w-xl leading-relaxed text-neutral-800">
        Anmategra dikerjakan mahasiswa ITB dan diteruskan setiap kepengurusan.
        Halaman ini mencatat nama mereka dari tahun ke tahun.
      </p>
      <nav
        aria-label="Tahun kepengurusan"
        className="mt-8 flex flex-wrap gap-3"
      >
        {KEPENGURUSAN.map((k) => (
          <a
            key={k.tahun}
            href={`#${idTahun(k.tahun)}`}
            className="rounded-full border border-primary-300 px-4 py-2 text-sm font-medium text-Blue-Dark hover:bg-primary-100"
          >
            {k.tahun}
          </a>
        ))}
      </nav>

      {KEPENGURUSAN.map((k) => (
        <section
          key={k.tahun}
          id={idTahun(k.tahun)}
          className="mt-16 scroll-mt-24 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10"
        >
          <h2 className="mb-8 text-3xl font-semibold tabular-nums text-Blue-Dark lg:sticky lg:top-28 lg:self-start">
            {k.tahun}
          </h2>
          <div className="space-y-14">
            {k.divisi.map((d) => (
              <div key={d.nama}>
                <h3 className="mb-5 border-b border-primary-300 pb-2 text-xl font-semibold text-primary-900">
                  {d.nama}
                </h3>
                <div className="grid gap-8 md:grid-cols-2">
                  <ul className="grid grid-cols-2 gap-4">
                    {d.pimpinan.map((o) => (
                      <Pimpinan key={o.nama} orang={o} />
                    ))}
                  </ul>
                  {d.staf.length > 0 ? (
                    <table className="h-fit w-full text-left text-sm">
                      <thead className="text-neutral-700">
                        <tr>
                          <th className="pb-2 font-medium">Nama</th>
                          <th className="pb-2 pl-3 font-medium">Jurusan</th>
                          <th className="pb-2 pl-3 font-medium">Jabatan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.staf.map((o) => (
                          <tr
                            key={o.nama}
                            className="border-t border-primary-200"
                          >
                            <td className="py-2.5 align-top font-medium text-primary-900">
                              {o.nama}
                            </td>
                            <td className="py-2.5 pl-3 align-top tabular-nums text-neutral-800">
                              {asal(o)}
                            </td>
                            <td className="py-2.5 pl-3 align-top text-neutral-800">
                              {o.jabatan}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-sm text-neutral-700">
                      Daftar staf kepengurusan ini belum diisi.
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
