import { notFound } from 'next/navigation';
import { CourseEdit } from '@/admin/Courses';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const { tab } = await searchParams;
  return <CourseEdit key={id} id={id} tab={tab === 'lessons' || tab === 'students' ? tab : 'content'} />;
}
