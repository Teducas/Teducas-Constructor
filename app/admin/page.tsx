import { Dashboard } from '@/admin/Dashboard';

export default async function Page({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  return <Dashboard welcomeParam={!!(await searchParams).welcome} />;
}
