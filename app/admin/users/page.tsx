import { Users } from '@/admin/Users';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <Users key={JSON.stringify(q)} q={q} />;
}
