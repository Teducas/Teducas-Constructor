import { Terms } from '@/admin/Terms';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <Terms key={JSON.stringify(q)} tax="post_tag" q={q} />;
}
