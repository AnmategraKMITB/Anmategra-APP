import { HakCipta, Identitas, Logo, Tautan } from './bagian';
import { SeniKampus } from './seni-kampus';

const GAYA_LINGKARAN = {
  clipPath: 'inset(0 0 60% 0)',
  border: '5px solid transparent',
  backgroundImage:
    'linear-gradient(#fafafa, #fafafa), linear-gradient(180deg, #99E5E5 0%, #2488C0 18%, #99E5E5 47%)',
  backgroundOrigin: 'border-box',
  backgroundClip: 'padding-box, border-box',
};

/**
 * Cadangan, belum dipasang di halaman mana pun: footer bergambar Aula Barat.
 * Gambarnya diolah dari foto A2613 di Wikimedia Commons (CC BY-SA 4.0); bila
 * dipakai, atribusinya wajib tampil di situs.
 * https://commons.wikimedia.org/wiki/File:A2613-ITB-Aula_barat.jpg
 */
export function FooterAulaBarat() {
  return (
    <footer className="relative overflow-hidden text-Blue-Dark">
      <div className="container mx-auto flex flex-col gap-10 px-4 pt-16 sm:px-12 lg:flex-row lg:justify-between">
        <div className="flex flex-col gap-4">
          <Logo />
          <Identitas />
          <HakCipta />
        </div>
        <Tautan className="lg:w-[640px]" />
      </div>
      <div className="relative mt-6 lg:-mt-4">
        {/* Lingkaran yang sama dengan hero, kini terbit di belakang atap. */}
        <div
          aria-hidden
          className="absolute left-1/2 top-[8%] aspect-square w-[min(900px,130vw)] -translate-x-1/2 rounded-full"
          style={GAYA_LINGKARAN}
        />
        <SeniKampus
          src="/images/footer/aula-barat.png"
          alt="Aula Barat ITB digambar dengan titik"
          warna="#2B6282"
          sorot="#00A5A5"
          alas="#FAFAFA"
          className="h-[300px] w-full sm:h-[400px] lg:h-[min(40vw,620px)]"
        />
      </div>
    </footer>
  );
}
