// Generado: la lógica está en src/site/course-routes.tsx
import { pageTitle } from '@/site/context';
import { resolveLesson } from '@/site/course-routes';

type Props = { params: Promise<{ slug: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> };
const resolve = async ({ params, searchParams }: Props) => { const p = await params; const sp = await searchParams; void p; void sp; return resolveLesson(p.slug, p.id); };

export async function generateMetadata(props: Props) { return { title: await pageTitle((await resolve(props)).title) }; }
export default async function Page(props: Props) { return (await resolve(props)).node; }
