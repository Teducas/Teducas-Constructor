import { MediaLibrary } from '@/admin/Media';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <MediaLibrary key={JSON.stringify(q)} q={q} />;
}
