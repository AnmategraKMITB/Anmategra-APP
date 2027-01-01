// Bagian bersama footer penuh: tautan, logo, identitas, dan hak cipta.
import Image from 'next/image';
import Link from 'next/link';
import AnmategraLogo from 'public/images/logo/anmategra-logo.svg';
import KMLogo from 'public/images/logo/kmitb-logo.png';
import KabinetLogo from 'public/images/logo/logo-kabinet.svg';
import PSDMLogo from 'public/images/logo/logo-psdm.svg';
import { cn } from '~/lib/utils';

const KELOMPOK: { judul: string; isi: [string, string][] }[] = [
  {
    judul: 'Anmategra',
    isi: [
      ['Apresiasi pengurus', '/apresiasi'],
      ['Panduan', '/manual'],
      ['Kode sumber', 'https://github.com/AnmategraKMITB/Anmategra-APP'],
    ],
  },
  {
    judul: 'Kebijakan',
    isi: [
      ['Kebijakan Privasi', '/privasi'],
      ['Syarat dan Ketentuan', '/ketentuan'],
      ['Privacy Policy', '/privacy'],
      ['Terms of Service', '/terms'],
    ],
  },
  {
    judul: 'Hubungi kami',
    isi: [
      ['anmategra@km.itb.ac.id', 'mailto:anmategra@km.itb.ac.id'],
      ['Instagram anmategra.itb', 'https://instagram.com/anmategra.itb'],
      ['X anmategra_itb', 'https://x.com/anmategra_itb?s=21'],
      ['LINE nayaka.zna (Nayaka)', ''],
      ['LINE raulinns (Narendra)', ''],
    ],
  },
];

export function Tautan({ className }: { className?: string }) {
  return (
    <nav
      aria-label="Tautan footer"
      className={cn(
        'grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3',
        className,
      )}
    >
      {KELOMPOK.map((k) => (
        <div key={k.judul} className="last:col-span-2 sm:last:col-span-1">
          <h2 className="mb-2 text-sm font-semibold">{k.judul}</h2>
          <ul className="text-sm">
            {k.isi.map(([nama, href]) => (
              <li key={nama} className="py-1">
                {href ? (
                  <Link
                    href={href}
                    className="underline-offset-4 hover:underline"
                  >
                    {nama}
                  </Link>
                ) : (
                  nama
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <Image src={KMLogo} alt="Logo KM ITB" className="h-12 w-auto" />
      <Image
        src={KabinetLogo}
        alt="Logo Kabinet KM ITB 2026/2027 Bermakna"
        className="h-12 w-auto"
      />
      <Image
        src={PSDMLogo}
        alt="Logo Kemenkoan PSDM KM ITB"
        className="h-12 w-auto"
      />
      <Image src={AnmategraLogo} alt="Logo Anmategra" className="h-12 w-auto" />
    </div>
  );
}

export function Identitas() {
  return (
    <div>
      <p className="text-xl font-semibold">Kementerian Anmategra</p>
      <p className="mt-1 max-w-sm text-sm leading-relaxed">
        Kemenkoan Pengembangan Sumber Daya Manusia (PSDM), Kabinet KM ITB
        2026/2027 &ldquo;Bermakna&rdquo;
      </p>
    </div>
  );
}

export function HakCipta() {
  return (
    <p className="max-w-md text-sm leading-relaxed">
      © 2026 Kementerian Anmategra KM ITB. Kode sumber terbuka di bawah{' '}
      <Link
        href="https://github.com/AnmategraKMITB/Anmategra-APP/blob/develop/LICENSE"
        className="underline underline-offset-4"
      >
        Lisensi AGPL-3.0
      </Link>
      .
    </p>
  );
}
