import Image from 'next/image';
import Link from 'next/link';
import AnmategraLogo from 'public/images/logo/anmategra-logo.svg';

const TAUTAN_RINGKAS = [
  ['Apresiasi pengurus', '/apresiasi'],
  ['Panduan', '/manual'],
  ['Kebijakan Privasi', '/privasi'],
  ['Syarat dan Ketentuan', '/ketentuan'],
  ['Kontak', 'mailto:anmategra@km.itb.ac.id'],
] as const;

/** Footer satu baris untuk halaman kerja, tanpa gambar. */
export function FooterRingkas() {
  return (
    <footer className="text-Blue-Dark">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-6 lg:flex-row lg:items-center lg:justify-between lg:px-12">
        <div className="flex items-center gap-3">
          <Image src={AnmategraLogo} alt="" className="h-9 w-auto" />
          <div className="text-sm leading-snug">
            <p className="font-semibold">Kementerian Anmategra</p>
            <p>
              © 2026 KM ITB,{' '}
              <Link
                href="https://github.com/AnmategraKMITB/Anmategra-APP/blob/develop/LICENSE"
                className="underline underline-offset-4"
              >
                Lisensi AGPL-3.0
              </Link>
            </p>
          </div>
        </div>
        <nav aria-label="Tautan footer">
          <ul className="flex flex-wrap gap-x-6 text-sm">
            {TAUTAN_RINGKAS.map(([nama, href]) => (
              <li key={href}>
                <Link
                  href={href}
                  className="inline-block py-1.5 underline-offset-4 hover:underline"
                >
                  {nama}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
