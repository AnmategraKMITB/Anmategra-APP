'use client';

import { useEffect, useRef } from 'react';
import { cn } from '~/lib/utils';

type Titik = { x: number; y: number; ink: number };

const SEL = 4.5;
const RADIUS_SOROT = 90;

/**
 * Menggambar gedung ITB dengan titik dari peta tinta: kanal merah menyimpan
 * ketebalan tinta, kanal hijau menandai yang bukan langit. Titik di sekitar
 * kursor membesar dan berganti warna.
 */
export function SeniKampus({
  src,
  alt,
  warna,
  sorot,
  alas,
  className,
}: {
  src: string;
  alt: string;
  warna: string;
  sorot: string;
  /** Warna pengisi di belakang gedung, supaya hiasan di baliknya tidak tembus. */
  alas: string;
  className?: string;
}) {
  const kotak = useRef<HTMLDivElement>(null);
  const dasar = useRef<HTMLCanvasElement>(null);
  const atas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = kotak.current;
    const bawah = dasar.current?.getContext('2d');
    const sorotan = atas.current?.getContext('2d');
    if (!el || !bawah || !sorotan) return undefined;
    const gambar = new Image();
    let titik: Titik[] = [];
    let sel = SEL;
    let frame = 0;

    const siapkan = (k: CanvasRenderingContext2D, w: number, h: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      k.canvas.width = w * dpr;
      k.canvas.height = h * dpr;
      k.scale(dpr, dpr);
    };

    const lukis = (k: CanvasRenderingContext2D, t: Titik, besar = 1) => {
      k.beginPath();
      k.arc(t.x, t.y, Math.sqrt(t.ink) * sel * 0.56 * besar, 0, 2 * Math.PI);
      k.fill();
    };

    const susun = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!gambar.naturalWidth || !w || !h) return;
      // Titik lebih halus di ponsel, supaya gedung tetap terbaca.
      sel = w < 640 ? SEL * 0.75 : SEL;
      const kolom = Math.ceil(w / sel);
      const baris = Math.ceil(h / sel);
      const kecil = document.createElement('canvas');
      kecil.width = kolom;
      kecil.height = baris;
      const kk = kecil.getContext('2d', { willReadFrequently: true });
      if (!kk) return;
      const skala = Math.max(w / gambar.naturalWidth, h / gambar.naturalHeight);
      const gw = gambar.naturalWidth * skala;
      const gh = gambar.naturalHeight * skala;
      kk.imageSmoothingQuality = 'high';
      kk.drawImage(
        gambar,
        (w - gw) / 2 / sel,
        (h - gh) / sel,
        gw / sel,
        gh / sel,
      );
      const px = kk.getImageData(0, 0, kolom, baris).data;

      siapkan(bawah, w, h);
      siapkan(sorotan, w, h);
      titik = [];
      bawah.fillStyle = alas;
      for (let y = 0; y < baris; y++) {
        for (let x = 0; x < kolom; x++) {
          const i = (y * kolom + x) * 4;
          const tinta = (px[i] ?? 0) / 255;
          const bukanLangit = (px[i + 1] ?? 0) > 127;
          if (bukanLangit) {
            bawah.fillRect(x * sel, y * sel, sel + 0.5, sel + 0.5);
          }
          const ink = Math.min(1, Math.max(0, (tinta - 0.2) / 0.62) ** 1.25);
          if (ink < 0.04) continue;
          titik.push({ x: (x + 0.5) * sel, y: (y + 0.5) * sel, ink });
        }
      }
      bawah.fillStyle = warna;
      for (const t of titik) lukis(bawah, t);
    };

    const hapus = () => {
      cancelAnimationFrame(frame);
      sorotan.clearRect(0, 0, el.clientWidth, el.clientHeight);
    };

    const gerak = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const kotakEl = el.getBoundingClientRect();
        const mx = e.clientX - kotakEl.left;
        const my = e.clientY - kotakEl.top;
        hapus();
        sorotan.fillStyle = sorot;
        for (const t of titik) {
          const jarak = Math.hypot(t.x - mx, t.y - my);
          if (jarak < RADIUS_SOROT) {
            lukis(sorotan, t, 1 + 0.35 * (1 - jarak / RADIUS_SOROT));
          }
        }
      });
    };

    gambar.addEventListener('load', susun);
    gambar.src = src;
    const pengamat = new ResizeObserver(susun);
    pengamat.observe(el);
    el.addEventListener('pointermove', gerak);
    el.addEventListener('pointerleave', hapus);
    return () => {
      cancelAnimationFrame(frame);
      gambar.removeEventListener('load', susun);
      pengamat.disconnect();
      el.removeEventListener('pointermove', gerak);
      el.removeEventListener('pointerleave', hapus);
    };
  }, [src, warna, sorot, alas]);

  return (
    <div ref={kotak} className={cn('relative', className)}>
      <span className="sr-only">{alt}</span>
      <canvas ref={dasar} aria-hidden className="absolute inset-0 size-full" />
      <canvas ref={atas} aria-hidden className="absolute inset-0 size-full" />
    </div>
  );
}
