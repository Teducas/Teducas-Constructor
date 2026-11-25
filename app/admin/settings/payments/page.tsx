import { PaymentSettings } from '@/admin/Courses';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <PaymentSettings q={await searchParams} />;
}
