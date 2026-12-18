// Estructura común del sitio público: cabecera, menú, contenido, barra lateral, pie y barra de sesión.
import type { ReactNode } from 'react';
import { can, type Options, type User } from '@/server/core';
import { menu, sidebarData, monthName, type MenuNode } from '@/server/site';
import { NavToggle, ThemeToggle } from './client';

export function SearchForm({ q = '' }: { q?: string }) {
  return (
    <form role="search" className="search-form" action="/" method="get">
      <label className="screen-reader" htmlFor={`s-${q.length}`}>Buscar</label>
      <input id={`s-${q.length}`} type="search" name="s" defaultValue={q} placeholder="Buscar…" />
      <button type="submit">Buscar</button>
    </form>
  );
}

function MenuItems({ items, current }: { items: MenuNode[]; current: string }) {
  return (
    <>{items.map((n, i) => (
      <li key={i} className={n.children.length ? 'has-children' : undefined}>
        <a href={n.url} className={n.url === current ? 'current' : undefined}>{n.label}</a>
        {n.children.length > 0 && <ul className="sub-menu"><MenuItems items={n.children} current={current} /></ul>}
      </li>
    ))}</>
  );
}

function Sidebar({ q }: { q: string }) {
  const d = sidebarData();
  return (
    <aside className="sidebar">
      <section className="widget"><SearchForm q={q} /></section>
      <section className="widget"><h2 className="widget-title">Publicaciones recientes</h2>
        <ul>{d.recent.length ? d.recent.map((p) => <li key={p.slug}><a href={`/${p.slug}`}>{p.title || '(sin título)'}</a></li>) : <li>No hay publicaciones.</li>}</ul></section>
      <section className="widget"><h2 className="widget-title">Comentarios recientes</h2>
        <ul className="recent-comments">{d.comments.length ? d.comments.map((c) => <li key={c.id}><span>{c.author_name}</span> en <a href={`/${c.slug}#comment-${c.id}`}>{c.title}</a></li>) : <li>Sin comentarios.</li>}</ul></section>
      <section className="widget"><h2 className="widget-title">Archivos</h2>
        <ul>{d.archives.map((a) => <li key={a.ym}><a href={`/${a.ym.replace('-', '/')}/`}>{monthName(a.ym)}</a> <span className="count">({a.n})</span></li>)}</ul></section>
      <section className="widget"><h2 className="widget-title">Categorías</h2>
        <ul>{d.categories.map((c) => <li key={c.slug}><a href={`/category/${c.slug}`}>{c.name}</a> <span className="count">({c.n})</span></li>)}</ul></section>
    </aside>
  );
}

export type ShellProps = {
  opts: Options; user: User | null; path: string; children: ReactNode;
  className?: string; editLink?: { href: string; label: string } | null;
  fullBleed?: boolean; bare?: boolean; noSidebar?: boolean; intro?: boolean; q?: string;
};

export function Shell({ opts, user, path, children, className = '', editLink, fullBleed = false, bare = false, noSidebar = false, intro = false, q = '' }: ShellProps) {
  const items = menu(opts);
  const showLogo = opts.show_logo !== false;
  const showSidebar = !!opts.show_sidebar && !noSidebar && !fullBleed;
  return (
    <div className={`site ${className}${user ? ' logged-in' : ''}`}>
      <a className="skip-link screen-reader" href="#main">Saltar al contenido</a>
      {!bare && (
        <header className={`site-header layout-${opts.header_layout === 'center' ? 'center' : 'left'}`}>
          <div className="wrap header-inner">
            <a className="brand" href="/">{showLogo ? <img className="brand-logo" src="/assets/teducas-logo.webp" alt={opts.blogname} /> : <span className="site-title">{opts.blogname}</span>}</a>
            <nav className="primary-nav" aria-label="Principal"><NavToggle /><ul className="menu"><MenuItems items={items} current={path} /></ul></nav>
            <div className="header-actions">
              <ThemeToggle />
              {user ? (
                <>
                  {can(user, 'edit_posts') && <a className="header-link" href="/admin">Panel</a>}
                  <a className="header-account" href="/mi-cuenta" title="Mis cursos y compras">
                    <span className="avatar" aria-hidden="true">{(user.display_name || user.login).trim().charAt(0).toUpperCase()}</span>
                    <span>Mi cuenta</span>
                  </a>
                </>
              ) : (
                <>
                  <a className="header-link" href={`/login?redirect_to=${encodeURIComponent(path)}`}>Iniciar sesión</a>
                  <a className="btn btn-sm" href="/registro">Crear cuenta</a>
                </>
              )}
            </div>
          </div>
        </header>
      )}
      {intro && <section className="intro"><div className="wrap"><p className="kicker">{opts.blogname}</p><h1>{opts.blogdescription || opts.blogname}</h1></div></section>}
      {fullBleed ? <main id="main" className="tb-main">{children}</main> : (
        <div className={`wrap site-content${showSidebar ? ' has-sidebar' : ''}`}>
          <main id="main">{children}</main>
          {showSidebar && <Sidebar q={q} />}
        </div>
      )}
      {!bare && (
        <footer className="site-footer"><div className="wrap footer-inner">
          <div className="footer-brand">{showLogo ? <img src="/assets/teducas-logo.webp" alt="" className="footer-logo" /> : <span className="site-title">{opts.blogname}</span>}<p>{opts.blogdescription}</p></div>
          <ul className="footer-menu"><MenuItems items={items} current={path} /></ul>
          <div className="footer-bottom">
            <p>{opts.footer_text || `© ${new Date().getFullYear()} ${opts.blogname}. Todos los derechos reservados.`}</p>
            <p><a href="/feed">RSS</a> · <a href={user ? '/admin' : '/login'}>{user ? 'Panel' : 'Acceder'}</a></p>
          </div>
        </div></footer>
      )}
      {user && (
        <div id="studio-dock" role="toolbar" aria-label="Herramientas">
          {can(user, 'edit_posts')
            ? <a href="/admin" className="dock-brand" title="Ir al panel"><span className="owl" /><span>Panel</span></a>
            : <a href="/mi-cuenta" className="dock-brand" title="Mis cursos y compras"><span className="owl" /><span>Mi cuenta</span></a>}
          {can(user, 'edit_posts') && <a href="/admin#/post-new">＋ Crear</a>}
          {editLink && <a href={editLink.href}>{editLink.label}</a>}
          <form method="post" action="/logout"><button type="submit" title={`Cerrar sesión de ${user.display_name || user.login}`}>Salir</button></form>
        </div>
      )}
    </div>
  );
}
