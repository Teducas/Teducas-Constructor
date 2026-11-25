// Generado: la lógica está en src/site/routes.tsx
import { pageNumber, pageTitle } from '@/site/context';
import { resolveDate } from '@/site/routes';

type Props = { params: Promise<{ slug: string; second: string; n: string }>; searchParams: Promise<Record<string, string | undefined>> };
const resolve = async ({ params, searchParams }: Props) => { const p = await params; const sp = await searchParams; void p; void sp; void pageNumber; return resolveDate(p.slug, p.second, pageNumber(p.n)); };

export async function generateMetadata(props: Props) { return { title: await pageTitle((await resolve(props)).title) }; }
export default async function Page(props: Props) { return (await resolve(props)).node; }
