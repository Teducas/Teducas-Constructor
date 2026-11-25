// Resolución de cada ruta pública: devuelve el título y el contenido (o 404 / redirección).
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { can } from '@/server/core';
import { anyBySlug, authorByLogin, canEditPost, childTermIds, liveById, liveBySlug, slugById, termBySlug, type Post } from '@/server/site';
import { siteContext } from './context';
import { PostList, SingleView, singleShellProps } from './posts';
import { Shell } from './Shell';

export type Resolved = { title?: string; node: ReactNode };
type Ctx = Awaited<ReturnType<typeof siteContext>>;
const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

function listOr404(ctx: Ctx, title: string | undefined, props: Parameters<typeof PostList>[0], shell: { className?: string; intro?: boolean; q?: string } = {}): Resolved {
  const list = PostList(props);
  if (!list) notFound();
  return { title, node: <Shell opts={ctx.opts} user={ctx.user} path={ctx.path} className={shell.className || 'archive'} intro={shell.intro} q={shell.q}>{list}</Shell> };
}
function single(ctx: Ctx, p: Post, unapproved = 0): Resolved {
  return { title: p.title, node: <Shell opts={ctx.opts} user={ctx.user} path={ctx.path} {...singleShellProps(p, ctx.user)}><SingleView p={p} user={ctx.user} opts={ctx.opts} unapproved={unapproved} /></Shell> };
}

// Portada: últimas publicaciones, página estática o búsqueda
export async function resolveHome(page: number, sp: { s?: string; p?: string; unapproved?: string }): Promise<Resolved> {
  const ctx = await siteContext();
  if (!Number.isFinite(page)) notFound();
  if (sp.p) { const slug = slugById(Number(sp.p)); if (slug) redirect('/' + slug); }
  if (sp.s !== undefined) {
    const q = String(sp.s);
    return listOr404(ctx, `Resultados de búsqueda: ${q}`, { opts: ctx.opts, query: { where: 'AND (p.title LIKE ? OR p.content LIKE ?)', params: [`%${q}%`, `%${q}%`], page },
      heading: <>Resultados de búsqueda: <span>{q}</span></>, base: '/', urlQuery: '?s=' + encodeURIComponent(q), search: q }, { q });
  }
  if (ctx.opts.show_on_front === 'page' && ctx.opts.page_on_front) {
    const front = page === 1 ? liveById(Number(ctx.opts.page_on_front)) : undefined;
    if (!front) notFound();
    return single(ctx, front, Number(sp.unapproved) || 0);
  }
  return listOr404(ctx, undefined, { opts: ctx.opts, query: { page, home: true }, base: '/' }, { className: 'home blog', intro: page === 1 });
}

// /{slug}: publicación, página, página de publicaciones o archivo de un año
export async function resolveSlug(rawSlug: string, page: number, sp: { unapproved?: string }): Promise<Resolved> {
  const ctx = await siteContext();
  const slug = dec(rawSlug);
  if (!Number.isFinite(page)) notFound();
  if (/^\d{4}$/.test(slug)) return resolveDate(slug, undefined, page);
  let post = liveBySlug(slug);
  if (post && post.id === Number(ctx.opts.page_for_posts) && ctx.opts.show_on_front === 'page') {
    return listOr404(ctx, post.title, { opts: ctx.opts, query: { page }, heading: post.title, base: '/' + post.slug });
  }
  if (page > 1) notFound();
  if (!post) {
    // Borradores, programadas y privadas: visibles para quien puede editarlas
    const any = anyBySlug(slug);
    if (any && (canEditPost(ctx.user, any) || (any.status === 'private' && can(ctx.user, 'edit_others')))) post = any;
  }
  if (!post) notFound();
  return single(ctx, post, Number(sp.unapproved) || 0);
}

export async function resolveTerm(kind: 'category' | 'tag', rawSlug: string, page: number): Promise<Resolved> {
  const ctx = await siteContext();
  if (!Number.isFinite(page)) notFound();
  const tax = kind === 'tag' ? 'post_tag' : 'category';
  const term = termBySlug(tax, dec(rawSlug));
  if (!term) notFound();
  const ids = [term.id, ...(tax === 'category' ? childTermIds(term.id) : [])];
  const label = kind === 'tag' ? 'Etiqueta' : 'Categoría';
  return listOr404(ctx, `${label}: ${term.name}`, { opts: ctx.opts, query: { where: `AND p.id IN (SELECT post_id FROM term_relationships WHERE term_id IN (${ids.map(() => '?').join(',')}))`, params: ids, page },
    heading: <>{label}: <span>{term.name}</span></>, description: term.description, base: `/${kind}/${term.slug}` });
}

export async function resolveAuthor(rawLogin: string, page: number): Promise<Resolved> {
  const ctx = await siteContext();
  if (!Number.isFinite(page)) notFound();
  const a = authorByLogin(dec(rawLogin));
  if (!a) notFound();
  const name = a.display_name || a.login;
  return listOr404(ctx, `Autor: ${name}`, { opts: ctx.opts, query: { where: 'AND p.author_id = ?', params: [a.id], page }, heading: <>Autor: <span>{name}</span></>, description: a.bio, base: `/author/${a.login}` });
}

export async function resolveDate(year: string, month: string | undefined, page: number): Promise<Resolved> {
  const ctx = await siteContext();
  if (!/^\d{4}$/.test(year) || (month !== undefined && !/^\d{2}$/.test(month)) || !Number.isFinite(page)) notFound();
  const prefix = year + (month ? '-' + month : '');
  const label = month ? new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(`${year}-${month}-15`)) : year;
  return listOr404(ctx, `Archivo: ${label}`, { opts: ctx.opts, query: { where: 'AND p.published_at LIKE ?', params: [prefix + '%'], page }, heading: <>Archivo: <span>{label}</span></>, base: `/${year}${month ? '/' + month : ''}` });
}
