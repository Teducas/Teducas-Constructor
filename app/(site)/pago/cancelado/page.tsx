// Generado: la lógica está en src/site/course-routes.tsx
import { pageTitle } from '@/site/context';
import { resolvePaymentResult } from '@/site/course-routes';

type Props = { params: Promise<{}>; searchParams: Promise<Record<string, string | undefined>> };
const resolve = async ({ params, searchParams }: Props) => { const p = await params; const sp = await searchParams; void p; void sp; return resolvePaymentResult('cancelado', sp as Record<string, string>); };

export async function generateMetadata(props: Props) { return { title: await pageTitle((await resolve(props)).title) }; }
export default async function Page(props: Props) { return (await resolve(props)).node; }
