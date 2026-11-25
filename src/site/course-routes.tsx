// Resolución de las rutas de cursos, cuenta, registro y pagos
import { forbidden, notFound, redirect } from 'next/navigation';
import {
  canAccessLesson, canManage, cancelOrder, confirmOrder, courseById, courseBySlug, lessonOf, lessonsOf, money, myCourses, myOrders, orderById,
  providers, publishedCourses, safeRedirect,
} from '@/server/courses';
import { siteContext } from './context';
import { Account, Catalog, CourseDetail, LessonView, Message, RegisterForm } from './courses';
import type { Resolved } from './routes';
import { Shell } from './Shell';

const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
type Ctx = Awaited<ReturnType<typeof siteContext>>;
const page = (ctx: Ctx, title: string, node: React.ReactNode, editLink?: { href: string; label: string } | null): Resolved =>
  ({ title, node: <Shell opts={ctx.opts} user={ctx.user} path={ctx.path} className="cx-page" fullBleed editLink={editLink}>{node}</Shell> });

export async function resolveCatalog(): Promise<Resolved> {
  const ctx = await siteContext();
  return page(ctx, 'Cursos', <Catalog list={publishedCourses()} />);
}

function visibleCourse(ctx: Ctx, slug: string) {
  const c = courseBySlug(dec(slug));
  if (!c || (c.status !== 'publish' && !canManage(ctx.user))) notFound();
  return c;
}

export async function resolveCourse(slug: string): Promise<Resolved> {
  const ctx = await siteContext();
  const c = visibleCourse(ctx, slug);
  return page(ctx, c.title, <CourseDetail c={c} user={ctx.user} lessons={lessonsOf(c.id)} />, canManage(ctx.user) ? { href: `/admin#/course/${c.id}`, label: '✎ Editar curso' } : null);
}

export async function resolveLesson(slug: string, id: string): Promise<Resolved> {
  const ctx = await siteContext();
  const c = visibleCourse(ctx, slug);
  const l = /^\d+$/.test(id) ? lessonOf(c.id, Number(id)) : undefined;
  if (!l) notFound();
  if (!canAccessLesson(ctx.user, c, l)) {
    if (!ctx.user) redirect(`/login?redirect_to=${encodeURIComponent(ctx.path)}`);
    forbidden(); // 403: lección del curso completo
  }
  return page(ctx, `${l.title} · ${c.title}`, <LessonView c={c} l={l} user={ctx.user} lessons={lessonsOf(c.id)} />);
}

export async function resolveAccount(): Promise<Resolved> {
  const ctx = await siteContext();
  if (!ctx.user) redirect('/login?redirect_to=/mi-cuenta');
  return page(ctx, 'Mi cuenta', <Account user={ctx.user} courses={myCourses(ctx.user.id)} orders={myOrders(ctx.user.id)} />);
}

export async function resolveRegister(sp: { redirect?: string }): Promise<Resolved> {
  const ctx = await siteContext();
  const to = safeRedirect(sp.redirect, '/mi-cuenta');
  if (ctx.user) redirect(to);
  return page(ctx, 'Crear cuenta', <RegisterForm blogname={ctx.opts.blogname} redirectTo={to} />);
}

// Páginas de pago: solo las ve el comprador del pedido
function ownOrder(ctx: Ctx, id?: string) {
  const order = orderById(Number(id));
  if (!order || !ctx.user || order.user_id !== ctx.user.id) notFound();
  return order;
}
export async function resolvePaymentResult(kind: 'exito' | 'cancelado', sp: Record<string, string>): Promise<Resolved> {
  const ctx = await siteContext();
  let order = ownOrder(ctx, sp.order);
  const c = courseById(order.course_id);
  const back = c ? <a className="btn" href={`/cursos/${c.slug}`}>Volver al curso</a> : null;
  if (kind === 'cancelado') {
    cancelOrder(order.id);
    return page(ctx, 'Pago cancelado', <Message><h1>Pago cancelado</h1><p className="cx-lead">No se ha realizado ningún cargo.</p>{back}</Message>);
  }
  order = await confirmOrder(order, sp);
  if (order.status === 'paid') {
    return page(ctx, '¡Pago completado!', (
      <Message><div className="cx-ok">✓</div><h1>¡Ya tienes acceso!</h1>
        <p className="cx-lead">Tu pago de {money(order.amount_cents, order.currency)} se ha completado. Te damos la bienvenida a <b>{order.course_title}</b>.</p>
        {c && <a className="btn cx-full" href={`/cursos/${c.slug}`}>Empezar el curso</a>}<a className="cx-note" href="/mi-cuenta">Ver mis cursos</a></Message>
    ));
  }
  if (order.status === 'failed') return page(ctx, 'Pago no completado', <Message><h1>El pago no se completó</h1><p className="cx-lead">No se ha realizado ningún cargo. Puedes intentarlo de nuevo.</p>{back}</Message>);
  return page(ctx, 'Confirmando el pago', (
    <Message><meta httpEquiv="refresh" content="4" /><div className="spinner-lg" /><h1>Estamos confirmando tu pago…</h1><p className="cx-lead">Esto suele tardar unos segundos. Esta página se actualizará sola.</p></Message>
  ));
}

export async function resolveDemoPayment(sp: { order?: string }): Promise<Resolved> {
  const ctx = await siteContext();
  const order = ownOrder(ctx, sp.order);
  if (order.provider !== 'demo' || !providers().includes('demo')) notFound();
  return page(ctx, 'Pasarela de prueba', (
    <Message>
      <p className="kicker">Pasarela de prueba</p><h1>Confirmar pago</h1>
      <p className="cx-lead">Esto es una simulación: <b>no se realizará ningún cargo</b>. Sirve para probar el flujo de compra antes de conectar Stripe o Square.</p>
      <div className="cx-demo-sum"><span>{order.course_title}</span><b>{money(order.amount_cents, order.currency)}</b></div>
      <form method="post" action={`/pago/demo?order=${order.id}`}>
        <button className="btn cx-full" name="action" value="pay">Simular pago correcto</button>
        <button className="btn cx-full secondary" name="action" value="cancel">Cancelar</button>
      </form>
    </Message>
  ));
}
