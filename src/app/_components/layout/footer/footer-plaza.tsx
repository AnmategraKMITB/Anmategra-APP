import { HakCipta, Identitas, Logo, Tautan } from './bagian';
import { SeniKampus } from './seni-kampus';

/** Footer penuh: teks menempati langit di antara atap labtek kembar. */
export function FooterPlaza() {
  return (
    <footer className="relative overflow-hidden text-Blue-Dark">
      <div className="relative z-10 mx-auto flex max-w-7xl flex-col gap-10 px-4 pt-16 sm:px-12 lg:flex-row lg:justify-between">
        <div className="flex flex-col gap-4">
          <Logo />
          <Identitas />
          <HakCipta />
        </div>
        <Tautan className="lg:w-[640px]" />
      </div>
      <div className="relative mt-6 min-[1440px]:-mt-[13vw]">
        <SeniKampus
          src="/images/footer/plaza-widya.png"
          alt="Plaza Widya ITB diapit labtek kembar, digambar dengan titik"
          warna="#2B6282"
          sorot="#00A5A5"
          alas="#FAFAFA"
          className="aspect-[1.58] w-full"
        />
      </div>
    </footer>
  );
}
