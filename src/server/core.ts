// Acceso a la lógica de negocio compartida (lib/*.js) desde las vistas de React.
// server.js la publica en globalThis.__teducas: así React y la API usan la misma base de datos y las mismas reglas.
import { cookies, headers } from 'next/headers';

export type User = { id: number; login: string; email: string; display_name: string; bio: string; role: string; created: string };
export type Options = {
  blogname: string; blogdescription: string; show_logo: boolean; color_scheme: 'auto' | 'dark' | 'light';
  posts_per_page: number; show_on_front: 'posts' | 'page'; page_on_front: number; page_for_posts: number;
  accent_color: string; show_sidebar: boolean; footer_text: string; header_layout: 'left' | 'center';
  require_name_email: boolean; menu_primary: unknown;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Core = any;
export function core(): Core {
  const c = (globalThis as { __teducas?: Core }).__teducas;
  if (!c) throw new Error('Teducas: arranca la aplicación con «npm start» (server.js), no con «next start».');
  return c;
}

export async function getUser(): Promise<User | null> {
  const c = core();
  const token = (await cookies()).get(c.cookieName)?.value;
  if (!token) return null;
  const s = c.D.get('SELECT user_id, expires FROM sessions WHERE token = ?', c.S.hashToken(token));
  if (!s || s.expires < Date.now()) return null;
  return c.U.userById(s.user_id) || null;
}
export const can = (user: User | null, cap: string): boolean => !!user && core().U.can(user, cap);

// Opciones del sitio. En la vista previa del Estudio de diseño (?_cp=…) un administrador ve los cambios sin guardar.
export async function getOptions(user?: User | null): Promise<Options> {
  const opts = core().D.getAllOptions() as Options;
  const cp = (await headers()).get('x-teducas-cp');
  if (cp && can(user ?? (await getUser()), 'manage_options')) { try { Object.assign(opts, JSON.parse(cp)); } catch { /* ignorar */ } }
  return opts;
}
export async function currentPath(): Promise<string> { return (await headers()).get('x-teducas-path') || '/'; }

export const esc = (s: unknown) => String(s ?? '');
export const formatDate = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : '');
