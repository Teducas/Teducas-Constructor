import type { ReactNode } from 'react';
import { SiteHead } from '@/site/SiteHead';
import { siteContext } from '@/site/context';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const { opts } = await siteContext();
  return (
    <>
      <SiteHead opts={opts} />
      {children}
    </>
  );
}
