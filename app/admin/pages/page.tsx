import { PostList } from '@/admin/PostList';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <PostList key={JSON.stringify(q)} type="page" q={q} />;
}
