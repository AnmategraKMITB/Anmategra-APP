'use client';

import { usePathname } from 'next/navigation';
import { isFullFooterPage } from '~/lib/workspace';

import { FooterPlaza } from './footer-plaza';
import { FooterRingkas } from './footer-ringkas';

/** Footer bergambar di halaman tampilan, footer satu baris di halaman kerja. */
export default function Footer() {
  const pathname = usePathname();
  // Purwarupa memakai layout layar penuh sendiri.
  if (pathname.startsWith('/prototype')) return null;
  return isFullFooterPage(pathname) ? <FooterPlaza /> : <FooterRingkas />;
}
