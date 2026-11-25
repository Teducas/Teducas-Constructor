import { Orders } from '@/admin/Courses';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <Orders key={JSON.stringify(q)} q={q} />;
}
