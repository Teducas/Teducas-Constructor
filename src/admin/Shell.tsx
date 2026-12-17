'use client';
// Estructura del panel: menú lateral, barra superior, tema claro/oscuro y avisos.
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api, Icon, initial, legacy, MeProvider, ToastProvider, useMe, useToast, type Me } from './lib';

type NavItem = { id: string; group: string; label: string; icon: string; cap?: string; notCap?: string; sub: [string, string, string?][] };
export const NAV: NavItem[] = [
  { id: 'dashboard', group: 'Contenido', label: 'Inicio', icon: 'dashboard', sub: [['Inicio', '/admin']] },
  { id: 'posts', group: 'Contenido', label: 'Publicaciones', icon: 'posts', cap: 'edit_posts', sub: [['Todas', '/admin/posts'], ['Nueva publicación', legacy('/post-new')], ['Categorías', '/admin/categories', 'manage_terms'], ['Etiquetas', '/admin/tags', 'manage_terms']] },
  { id: 'pages', group: 'Contenido', label: 'Páginas', icon: 'pages', cap: 'edit_pages', sub: [['Todas', '/admin/pages'], ['Nueva página', '/admin/builder/new']] },
  { id: 'courses', group: 'Contenido', label: 'Cursos', icon: 'course', cap: 'manage_courses', sub: [['Todos los cursos', '/admin/courses'], ['Nuevo curso', '/admin/courses/new'], ['Ventas', '/admin/orders']] },
  { id: 'media', group: 'Contenido', label: 'Biblioteca', icon: 'media', cap: 'upload', sub: [['Todos los archivos', '/admin/media'], ['Subir archivos', '/admin/media?upload=1']] },
  { id: 'comments', group: 'Contenido', label: 'Comentarios', icon: 'comments', cap: 'moderate_comments', sub: [['Comentarios', '/admin/comments']] },
  { id: 'appearance', group: 'Sitio', label: 'Diseño', icon: 'appearance', cap: 'manage_options', sub: [['Estudio de diseño', '/admin/customize'], ['Navegación', '/admin/menus']] },
  { id: 'users', group: 'Sitio', label: 'Equipo', icon: 'users', cap: 'manage_users', sub: [['Miembros', '/admin/users'], ['Invitar miembro', '/admin/users/new'], ['Mi perfil', '/admin/profile']] },
  { id: 'profile', group: 'Sitio', label: 'Mi perfil', icon: 'profile', notCap: 'manage_users', sub: [['Mi perfil', '/admin/profile']] },
  { id: 'settings', group: 'Sitio', label: 'Configuración', icon: 'settings', cap: 'manage_options', sub: [['General', '/admin/settings/general'], ['Lectura', '/admin/settings/reading'], ['Comentarios', '/admin/settings/discussion'], ['Pagos', '/admin/settings/payments', 'manage_payments']] },
];
const SECTION_OF: [RegExp, string][] = [
  [/^\/admin\/(posts|categories|tags)/, 'posts'], [/^\/admin\/pages/, 'pages'], [/^\/admin\/comments/, 'comments'],
  [/^\/admin\/(courses|orders)/, 'courses'], [/^\/admin\/media/, 'media'], [/^\/admin\/(customize|menus)/, 'appearance'],
  [/^\/admin\/users/, 'users'], [/^\/admin\/profile/, 'users'], [/^\/admin\/settings/, 'settings'],
];
// Enlaces antiguos con almohadilla (#/…): se llevan a la pantalla nueva o al panel anterior
function fromHash(hash: string): string {
  const [p, q = ''] = hash.replace(/^#/, '').split('?');
  const qq = q ? '?' + q : '';
  const map: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^\/?$/, () => '/admin'], [/^\/(posts|pages|categories|tags|comments|users|profile|media|menus|customize|courses|orders)$/, (m) => `/admin/${m[1]}`],
    [/^\/user-new$/, () => '/admin/users/new'], [/^\/user\/(\d+)$/, (m) => `/admin/users/${m[1]}`],
    [/^\/course-new$/, () => '/admin/courses/new'], [/^\/builder-new$/, () => '/admin/builder/new'], [/^\/builder\/(\d+)$/, (m) => `/admin/builder/${m[1]}`], [/^\/course\/(\d+)$/, (m) => `/admin/courses/${m[1]}`],
    [/^\/settings\/(general|reading|discussion|payments)$/, (m) => `/admin/settings/${m[1]}`],
  ];
  for (const [re, to] of map) { const m = p.match(re); if (m) return to(m) + qq; }
  return legacy(p + qq);
}

const THEME_KEY = 'teducas:admin-theme';
const THEME_LABEL: Record<string, string> = { auto: 'Automático (según el sistema)', light: 'Claro', dark: 'Oscuro' };
function readTheme() { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; } }
function applyTheme(p: string) {
  document.documentElement.dataset.theme = p === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : p;
}
// Pide a la barra lateral que vuelva a contar los comentarios pendientes
export const refreshPending = () => window.dispatchEvent(new Event('teducas:pending'));

export function ThemeButton() {
  const { toast } = useToast();
  const [pref, setPref] = useState('auto');
  useEffect(() => {
    setPref(readTheme());
    const mq = matchMedia('(prefers-color-scheme: light)');
    const on = () => { if (readTheme() === 'auto') applyTheme('auto'); };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const cycle = () => {
    const next = ({ auto: 'light', light: 'dark', dark: 'auto' } as Record<string, string>)[pref];
    try { localStorage.setItem(THEME_KEY, next); } catch { /* sin almacenamiento */ }
    applyTheme(next); setPref(next);
    toast(`Tema: ${THEME_LABEL[next]}`, 'info', 1600);
  };
  const title = `Tema: ${THEME_LABEL[pref]}. Clic para cambiar`;
  return <button type="button" className="icon-btn theme-toggle" title={title} aria-label={title} onClick={cycle}><Icon name={pref === 'auto' ? 'auto' : pref === 'light' ? 'sun' : 'moon'} /></button>;
}

// Las pantallas aún no migradas se abren con navegación completa (panel anterior); las nuevas, sin recargar
function NavLink({ href, className, children, title }: { href: string; className?: string; children: ReactNode; title?: string }) {
  return href.startsWith('/admin/clasico') ? <a href={href} className={className} title={title}>{children}</a> : <Link href={href} className={className} title={title}>{children}</Link>;
}

function Frame({ children }: { children: ReactNode }) {
  const { me, can } = useMe();
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const [folded, setFolded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, setPending] = useState(me.pending);
  useEffect(() => {
    if (location.hash.startsWith('#/')) { const to = fromHash(location.hash); if (to.startsWith('/admin/clasico')) location.replace(to); else router.replace(to); }
    try { setFolded(localStorage.getItem('prensa:folded') === '1'); } catch { /* */ }
  }, [router]);
  useEffect(() => { document.body.classList.toggle('folded', folded); }, [folded]);
  useEffect(() => { document.body.classList.toggle('menu-open', menuOpen); }, [menuOpen]);
  useEffect(() => {
    const load = () => { if (can('moderate_comments')) api<{ pending: number }>('GET', '/api/me').then((r) => setPending(r.pending)).catch(() => {}); };
    setMenuOpen(false); load();
    window.addEventListener('teducas:pending', load);
    return () => window.removeEventListener('teducas:pending', load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  let section = 'dashboard';
  for (const [re, id] of SECTION_OF) if (re.test(pathname)) { section = id; break; }
  if (section === 'users' && !can('manage_users')) section = 'profile';
  const current = pathname + (search.toString() ? '?' + search.toString() : '');
  const items = NAV.filter((n) => (!n.cap || can(n.cap)) && (!n.notCap || !can(n.notCap)));
  const name = me.display_name || me.login;
  const ROLE: Record<string, string> = { administrator: 'Administración', editor: 'Edición', author: 'Autoría', contributor: 'Colaboración', subscriber: 'Lector' };
  const toggleFold = () => { const v = !folded; setFolded(v); try { localStorage.setItem('prensa:folded', v ? '1' : '0'); } catch { /* */ } };
  const logout = async () => { await api('POST', '/api/logout').catch(() => {}); location.href = '/login?loggedout=1'; };
  let lastGroup = '';
  return (
    <>
      <aside id="adminmenu" aria-label="Menú principal">
        <Link className="side-brand" href="/admin" aria-label="Teducas — inicio"><img className="brand-full" src="/assets/teducas-logo.webp" alt="" /><span className="brand-mark" /></Link>
        <nav className="side-nav">
          {items.map((n) => {
            const subs = n.sub.filter((s) => !s[2] || can(s[2]));
            const head = n.group !== lastGroup ? <div className="nav-group">{n.group}</div> : null;
            lastGroup = n.group;
            const A = NavLink;
            return (
              <div key={n.id}>
                {head}
                <div className={`menu-top${n.id === section ? ' current' : ''}`} data-section={n.id}>
                  <A className="menu-link" href={subs[0][1]} title={n.label}><Icon name={n.icon} /><span className="menu-label">{n.label}</span>{n.id === 'comments' && pending > 0 && <span className="badge">{pending}</span>}</A>
                  {subs.length > 1 && (
                    <div className="submenu"><div className="submenu-title">{n.label}</div>
                      {subs.map(([label, href]) => <A key={href} href={href} className={href === current || href === pathname ? 'current' : undefined}>{label}</A>)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="side-foot">
          <Link className="side-user" href="/admin/profile"><span className="avatar">{initial(name)}</span><span className="menu-label"><b>{name}</b><small>{ROLE[me.role] || ''}</small></span></Link>
          <div className="side-actions">
            <button className="icon-btn" onClick={toggleFold} title="Contraer menú"><Icon name="collapse" /></button>
            <button className="icon-btn" onClick={logout} title="Cerrar sesión"><Icon name="logout" /></button>
          </div>
        </div>
      </aside>
      <div id="content">
        <header className="topbar">
          <button className="icon-btn tb-burger" aria-label="Mostrar menú" onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" /></button>
          <div className="crumb"><span className="crumb-site">{me.site.name}</span><span className="crumb-sep">/</span><b>{NAV.find((n) => n.id === section)?.label}</b></div>
          <div className="topbar-actions">
            <ThemeButton />
            <a className="pill-link ab-site" href="/" target="_blank" rel="noopener"><Icon name="external" /><span>Ver sitio</span></a>
            {can('moderate_comments') && <Link className="icon-btn bell" href="/admin/comments?status=pending" title="Comentarios por revisar"><Icon name="bell" />{pending > 0 && <span className="dot-count">{pending}</span>}</Link>}
            {can('edit_posts') && (
              <div className="create has-menu" tabIndex={0}><span className="button button-primary"><Icon name="plus" />Crear</span>
                <div className="ab-menu">
                  <a href={legacy('/post-new')}><Icon name="posts" />Publicación</a>
                  {can('edit_pages') && <Link href="/admin/builder/new"><Icon name="pages" />Página</Link>}
                  {can('manage_courses') && <Link href="/admin/courses/new"><Icon name="course" />Curso</Link>}
                  {can('upload') && <Link href="/admin/media?upload=1"><Icon name="media" />Archivo</Link>}
                  {can('manage_users') && <Link href="/admin/users/new"><Icon name="users" />Miembro</Link>}
                </div>
              </div>
            )}
          </div>
        </header>
        <div id="view">{children}</div>
      </div>
      <div className="scrim" onClick={() => setMenuOpen(false)} />
    </>
  );
}

export function AdminApp({ me, children }: { me: Me; children: ReactNode }) {
  return <MeProvider me={me}><ToastProvider><Frame>{children}</Frame></ToastProvider></MeProvider>;
}
