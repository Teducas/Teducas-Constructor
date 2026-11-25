// Consultas del sitio público (mismas reglas que el tema anterior: solo contenido publicado y ya visible).
import { core, type Options, type User } from './core';

export type Post = {
  id: number; type: 'post' | 'page'; title: string; slug: string; content: string; excerpt: string; status: string;
  author_id: number; parent_id: number; featured_media: number; comment_status: string; sticky: number;
  published_at: string; created: string; modified: string; builder: string | null;
};
export type Term = { id: number; name: string; slug: string; description: string; taxonomy: string };
export type MenuNode = { label: string; url: string; children: MenuNode[] };
export type Comment = { id: number; post_id: number; parent_id: number; author_name: string; author_url: string; content: string; created: string; status: string; pending?: boolean };

const now = () => new Date().toISOString();
const LIVE = () => core().U.LIVE as string; // "status IN ('publish','future') AND published_at <= ?"
const pLIVE = () => 'p.' + LIVE().replace('published_at', 'p.published_at');

export const menu = (opts: Options): MenuNode[] => core().T.resolveMenu(opts);
export const mediaUrl = (id: number): string => core().U.mediaUrl(id);
export const permalink = (p: { slug: string }) => '/' + p.slug;
export const excerpt = (p: Post): string => core().U.makeExcerpt(p);
export const termsOf = (postId: number, tax: 'category' | 'post_tag'): Term[] => core().U.postTerms(postId, tax);
export const userById = (id: number): User | null => core().U.userById(id) || null;
export const canEditPost = (user: User | null, p: Post): boolean => !!user && core().U.canEditPost(user, p);
export const approvedCount = (postId: number): number => core().D.get("SELECT COUNT(*) n FROM comments WHERE post_id = ? AND status='approved'", postId).n;

export function liveBySlug(slug: string): Post | undefined {
  return core().D.get(`SELECT * FROM posts WHERE slug = ? AND ${LIVE()}`, slug, now());
}
export function liveById(id: number): Post | undefined {
  return core().D.get(`SELECT * FROM posts WHERE id = ? AND ${LIVE()}`, id, now());
}
export function anyBySlug(slug: string): Post | undefined {
  return core().D.get("SELECT * FROM posts WHERE slug = ? AND status != 'trash' ORDER BY id DESC", slug);
}
export function slugById(id: number): string | undefined { return core().D.get('SELECT slug FROM posts WHERE id = ?', id)?.slug; }

export type ListQuery = { where?: string; params?: unknown[]; page?: number; home?: boolean };
export function listPosts(opts: Options, { where = '', params = [], page = 1, home = false }: ListQuery) {
  const per = Math.max(1, Number(opts.posts_per_page) || 6);
  const from = `FROM posts p WHERE p.type='post' AND ${pLIVE()} ${where}`;
  const total: number = core().D.get(`SELECT COUNT(*) n ${from}`, now(), ...params).n;
  const order = home ? 'p.sticky DESC, p.published_at DESC' : 'p.published_at DESC';
  const posts: Post[] = core().D.all(`SELECT p.* ${from} ORDER BY ${order} LIMIT ? OFFSET ?`, now(), ...params, per, (page - 1) * per);
  return { posts, total, pages: Math.max(1, Math.ceil(total / per)) };
}
export const termBySlug = (tax: string, slug: string): Term | undefined => core().D.get('SELECT * FROM terms WHERE taxonomy = ? AND slug = ?', tax, slug);
export const childTermIds = (id: number): number[] => core().D.all('SELECT id FROM terms WHERE parent_id = ?', id).map((r: { id: number }) => r.id);
export const authorByLogin = (login: string): User | undefined => core().D.get('SELECT id, login, display_name, bio, role FROM users WHERE login = ?', login);

export function neighbours(p: Post) {
  const t = now();
  return {
    prev: core().D.get(`SELECT title, slug FROM posts WHERE type='post' AND ${LIVE()} AND published_at < ? ORDER BY published_at DESC LIMIT 1`, t, p.published_at) as Pick<Post, 'title' | 'slug'> | undefined,
    next: core().D.get(`SELECT title, slug FROM posts WHERE type='post' AND ${LIVE()} AND published_at > ? ORDER BY published_at ASC LIMIT 1`, t, p.published_at) as Pick<Post, 'title' | 'slug'> | undefined,
  };
}
export function comments(postId: number, unapproved = 0): Comment[] {
  const list: Comment[] = core().D.all("SELECT * FROM comments WHERE post_id = ? AND status = 'approved' ORDER BY created ASC", postId);
  if (unapproved) {
    const c = core().D.get("SELECT * FROM comments WHERE id = ? AND post_id = ? AND status = 'pending'", unapproved, postId);
    if (c) list.push({ ...c, pending: true });
  }
  return list;
}
export function sidebarData() {
  const t = now(); const D = core().D;
  return {
    recent: D.all(`SELECT title, slug FROM posts WHERE type='post' AND ${LIVE()} ORDER BY published_at DESC LIMIT 5`, t) as { title: string; slug: string }[],
    comments: D.all(`SELECT c.id, c.author_name, p.title, p.slug FROM comments c JOIN posts p ON p.id = c.post_id
      WHERE c.status = 'approved' AND p.status IN ('publish','future') ORDER BY c.created DESC LIMIT 5`) as { id: number; author_name: string; title: string; slug: string }[],
    archives: D.all(`SELECT substr(published_at,1,7) ym, COUNT(*) n FROM posts WHERE type='post' AND ${LIVE()} GROUP BY ym ORDER BY ym DESC LIMIT 12`, t) as { ym: string; n: number }[],
    categories: D.all(`SELECT t.name, t.slug, COUNT(p.id) n FROM terms t JOIN term_relationships r ON r.term_id = t.id
      JOIN posts p ON p.id = r.post_id AND p.type='post' AND ${pLIVE()} WHERE t.taxonomy='category' GROUP BY t.id HAVING n > 0 ORDER BY t.name`, t) as { name: string; slug: string; n: number }[],
  };
}
export const monthName = (ym: string) => new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(ym + '-15'));
export const builderMeta = (p: Post): { template?: string; showTitle?: boolean } => { try { return JSON.parse(p.builder || '{}').meta || {}; } catch { return {}; } };
