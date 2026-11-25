import { notFound } from 'next/navigation';
import { UserForm } from '@/admin/Users';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  return <UserForm key={id} id={id} />;
}
