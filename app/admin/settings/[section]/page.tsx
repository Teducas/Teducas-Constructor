import { notFound } from 'next/navigation';
import { Settings, type Section } from '@/admin/Settings';

const SECTIONS = ['general', 'reading', 'discussion'];

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!SECTIONS.includes(section)) notFound();
  return <Settings key={section} section={section as Section} />;
}
