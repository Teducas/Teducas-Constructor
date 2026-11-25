import { Comments } from '@/admin/Comments';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <Comments key={JSON.stringify(q)} q={q} />;
}
