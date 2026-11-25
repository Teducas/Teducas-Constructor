'use strict';
// Tema público: renderiza el sitio en el servidor (como un tema clásico de PHP).
const { all, get } = require('./db');
const { esc, makeExcerpt, formatDate, autop, LIVE, nowIso, postTerms, mediaUrl, userById, permalink, can, canEditPost } = require('./util');

// ---------- Menú ----------
function resolveMenu(opts) {
  let items = opts.menu_primary;
  if (!Array.isArray(items)) {
    items = [{ type: 'custom', label: 'Inicio', url: '/', depth: 0 }];
    for (const p of all(`SELECT id, title FROM posts WHERE type = 'page' AND parent_id = 0 AND ${LIVE} ORDER BY menu_order, title`, nowIso())) {
      items.push({ type: 'page', object_id: p.id, label: p.title, depth: 0 });
    }
    if (get("SELECT 1 FROM courses WHERE status = 'publish' LIMIT 1")) items.splice(1, 0, { type: 'custom', label: 'Cursos', url: '/cursos', depth: 0 });
  }
  const out = [];
  for (const it of items) {
    let url = it.url || '#';
    let label = it.label;
    if (it.type === 'page' || it.type === 'post') {
      const p = get('SELECT slug, title, status FROM posts WHERE id = ?', it.object_id);
      if (!p || p.status === 'trash') continue;
      url = permalink(p); label = label || p.title;
    } else if (it.type === 'category') {
      const t = get('SELECT slug, name FROM terms WHERE id = ?', it.object_id);
      if (!t) continue;
      url = '/category/' + t.slug; label = label || t.name;
    }
    const node = { label, url, children: [] };
    if (it.depth > 0 && out.length) out[out.length - 1].children.push(node);
    else out.push(node);
  }
  return out;
}
function renderMenu(opts, current) {
  const li = (n) => {
    const active = n.url === current ? ' class="current"' : '';
    const sub = n.children.length ? `<ul class="sub-menu">${n.children.map(li).join('')}</ul>` : '';
    return `<li${n.children.length ? ' class="has-children"' : ''}><a href="${esc(n.url)}"${active}>${esc(n.label)}</a>${sub}</li>`;
  };
  return resolveMenu(opts).map(li).join('');
}

// ---------- Widgets de la barra lateral ----------
function sidebar(q = '') {
  const t = nowIso();
  const recent = all(`SELECT title, slug FROM posts WHERE type='post' AND ${LIVE} ORDER BY published_at DESC LIMIT 5`, t);
  const comments = all(`SELECT c.id, c.author_name, p.title, p.slug FROM comments c JOIN posts p ON p.id = c.post_id
    WHERE c.status = 'approved' AND p.status IN ('publish','future') ORDER BY c.created DESC LIMIT 5`);
  const cats = all(`SELECT t.name, t.slug, COUNT(p.id) n FROM terms t
    JOIN term_relationships r ON r.term_id = t.id JOIN posts p ON p.id = r.post_id AND p.type='post' AND p.${LIVE.replace('status', 'status').replace('published_at', 'p.published_at')}
    WHERE t.taxonomy='category' GROUP BY t.id HAVING n > 0 ORDER BY t.name`, t);
  const archives = all(`SELECT substr(published_at,1,7) ym, COUNT(*) n FROM posts WHERE type='post' AND ${LIVE} GROUP BY ym ORDER BY ym DESC LIMIT 12`, t);
  const monthName = (ym) => new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(ym + '-15'));
  return `<aside class="sidebar">
    <section class="widget">${searchForm(q)}</section>
    <section class="widget"><h2 class="widget-title">Publicaciones recientes</h2><ul>${recent.map((p) => `<li><a href="/${esc(p.slug)}">${esc(p.title || '(sin título)')}</a></li>`).join('') || '<li>No hay publicaciones.</li>'}</ul></section>
    <section class="widget"><h2 class="widget-title">Comentarios recientes</h2><ul class="recent-comments">${comments.map((c) => `<li><span>${esc(c.author_name)}</span> en <a href="/${esc(c.slug)}#comment-${c.id}">${esc(c.title)}</a></li>`).join('') || '<li>Sin comentarios.</li>'}</ul></section>
    <section class="widget"><h2 class="widget-title">Archivos</h2><ul>${archives.map((a) => `<li><a href="/${a.ym.replace('-', '/')}/">${esc(monthName(a.ym))}</a> <span class="count">(${a.n})</span></li>`).join('')}</ul></section>
    <section class="widget"><h2 class="widget-title">Categorías</h2><ul>${cats.map((c) => `<li><a href="/category/${esc(c.slug)}">${esc(c.name)}</a> <span class="count">(${c.n})</span></li>`).join('')}</ul></section>
  </aside>`;
}
const searchForm = (q = '') => `<form role="search" class="search-form" action="/" method="get">
  <label class="screen-reader" for="s-${q.length}">Buscar</label>
  <input id="s-${q.length}" type="search" name="s" value="${esc(q)}" placeholder="Buscar…"><button type="submit">Buscar</button></form>`;

// ---------- Layout ----------
function layout(ctx, { title, body, bodyClass = '', editLink = '', noSidebar = false, fullBleed = false, bare = false, noDock = false, extraHead = '' }) {
  const { opts, user } = ctx;
  const showSidebar = opts.show_sidebar && !noSidebar && !fullBleed;
  const fullTitle = title ? `${title} – ${opts.blogname}` : `${opts.blogname}${opts.blogdescription ? ' – ' + opts.blogdescription : ''}`;
  // Barra flotante para quien tiene sesión iniciada
  const dock = user && !noDock ? `<div id="studio-dock" role="toolbar" aria-label="Herramientas">
      ${can(user, 'edit_posts') ? '<a href="/admin" class="dock-brand" title="Ir al panel"><span class="owl"></span><span>Panel</span></a>' : '<a href="/mi-cuenta" class="dock-brand" title="Mis cursos y compras"><span class="owl"></span><span>Mi cuenta</span></a>'}
      ${can(user, 'edit_posts') ? `<a href="/admin#/post-new">＋ Crear</a>` : ''}
      ${editLink}
      <form method="post" action="/logout"><button type="submit" title="Cerrar sesión de ${esc(user.display_name || user.login)}">Salir</button></form></div>` : '';
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent_color) ? opts.accent_color : '#FCB606';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const accentInk = lum > 0.55 ? '#000000' : '#FFFFFF';
  // Versión del acento legible como TEXTO en cada modo (oscurecida sobre fondo claro, aclarada sobre fondo oscuro)
  const hex = (k) => '#' + [r, g, b].map((v) => Math.round(k(v)).toString(16).padStart(2, '0')).join('');
  const accentFgLight = lum > 0.45 ? hex((v) => v * 0.55) : accent;
  const accentFgDark = lum < 0.35 ? hex((v) => v + (255 - v) * 0.5) : accent;
  const scheme = ['auto', 'dark', 'light'].includes(opts.color_scheme) ? opts.color_scheme : 'auto';
  const showLogo = opts.show_logo !== false;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<script>(function(){var d='${scheme}';try{if(!/[?&]_cp=/.test(location.search)){var p=localStorage.getItem('teducas:theme');if(p==='light'||p==='dark')d=p;}}catch(e){}if(d==='auto')d=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=d;})();</script>
<meta name="description" content="${esc(opts.blogdescription)}">
<meta name="theme-color" content="#111212" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="#F8F6F0" media="(prefers-color-scheme: light)">
<link rel="alternate" type="application/rss+xml" title="${esc(opts.blogname)} » Feed" href="/feed">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,500;0,600;0,700;1,500&family=Poppins:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/assets/theme.css">
<style>:root{--accent:${accent};--accent-ink:${accentInk};--accent-fg-dark:${accentFgDark};--accent-fg-light:${accentFgLight}}</style>
<script src="/assets/builder-front.js" defer></script>
${extraHead}
</head><body class="${bodyClass}${user && !noDock ? ' logged-in' : ''}">
<a class="skip-link screen-reader" href="#main">Saltar al contenido</a>
${bare ? '' : `<header class="site-header layout-${opts.header_layout === 'center' ? 'center' : 'left'}"><div class="wrap header-inner">
  <a class="brand" href="/">${showLogo ? `<img class="brand-logo" src="/assets/teducas-logo.webp" alt="${esc(opts.blogname)}">` : `<span class="site-title">${esc(opts.blogname)}</span>`}</a>
  <nav class="primary-nav" aria-label="Principal"><button class="nav-toggle" aria-expanded="false" onclick="this.setAttribute('aria-expanded',this.getAttribute('aria-expanded')!=='true')"><span></span>Menú</button>
  <ul class="menu">${renderMenu(opts, ctx.path)}</ul></nav>
  <button type="button" class="theme-toggle" aria-label="Cambiar entre modo claro y oscuro" title="Modo claro / oscuro"
    onclick="var h=document.documentElement,n=h.dataset.theme==='light'?'dark':'light';h.dataset.theme=n;try{localStorage.setItem('teducas:theme',n)}catch(e){}">
    <svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
    <svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
  </button>
</div></header>`}
${ctx.path === '/' && !ctx.query.s && bodyClass.includes('home') ? `<section class="intro"><div class="wrap"><p class="kicker">${esc(opts.blogname)}</p><h1>${esc(opts.blogdescription || opts.blogname)}</h1></div></section>` : ''}
${fullBleed ? `<main id="main" class="tb-main">${body}</main>` : `<div class="wrap site-content${showSidebar ? ' has-sidebar' : ''}">
<main id="main">${body}</main>
${showSidebar ? sidebar(ctx.query.s || '') : ''}
</div>`}
${bare ? '' : `<footer class="site-footer"><div class="wrap footer-inner">
  <div class="footer-brand">${showLogo ? '<img src="/assets/teducas-logo.webp" alt="" class="footer-logo">' : `<span class="site-title">${esc(opts.blogname)}</span>`}<p>${esc(opts.blogdescription)}</p></div>
  <ul class="footer-menu">${renderMenu(opts, ctx.path)}</ul>
  <div class="footer-bottom"><p>${opts.footer_text ? esc(opts.footer_text) : `© ${new Date().getFullYear()} ${esc(opts.blogname)}. Todos los derechos reservados.`}</p>
  <p><a href="/feed">RSS</a> · <a href="${user ? '/admin' : '/login'}">${user ? 'Panel' : 'Acceder'}</a></p></div>
</div></footer>`}
${dock}
</body></html>`;
}

// ---------- Piezas de publicaciones ----------
function entryMeta(p) {
  const author = userById(p.author_id);
  const n = get("SELECT COUNT(*) n FROM comments WHERE post_id = ? AND status='approved'", p.id).n;
  return `<div class="entry-meta">
    <time datetime="${esc(p.published_at)}">${formatDate(p.published_at)}</time>
    ${author ? `· por <a href="/author/${esc(author.login)}">${esc(author.display_name || author.login)}</a>` : ''}
    ${p.comment_status === 'open' || n ? `· <a href="${permalink(p)}#comments">${n === 0 ? 'Sin comentarios' : n === 1 ? '1 comentario' : n + ' comentarios'}</a>` : ''}
  </div>`;
}
function catLinks(p) {
  const cats = postTerms(p.id, 'category');
  return cats.length ? `<div class="entry-cats">${cats.map((c) => `<a href="/category/${esc(c.slug)}">${esc(c.name)}</a>`).join('')}</div>` : '';
}
function card(p) {
  const img = mediaUrl(p.featured_media);
  return `<article class="card${p.sticky ? ' sticky' : ''}">
    ${img ? `<a class="card-thumb" href="${permalink(p)}"><img src="${esc(img)}" alt="" loading="lazy"></a>` : ''}
    <div class="card-body">
      ${catLinks(p)}
      <h2 class="entry-title"><a href="${permalink(p)}">${esc(p.title || '(sin título)')}</a></h2>
      ${entryMeta(p)}
      <p class="entry-summary">${esc(makeExcerpt(p))}</p>
      <a class="more-link" href="${permalink(p)}">Seguir leyendo <span aria-hidden="true">→</span></a>
    </div></article>`;
}
function pagination(page, totalPages, base, query = '') {
  if (totalPages <= 1) return '';
  const href = (n) => (n === 1 ? base || '/' : `${base.replace(/\/$/, '')}/page/${n}`) + query;
  let out = '<nav class="pagination" aria-label="Paginación">';
  if (page > 1) out += `<a href="${href(page - 1)}">← Anteriores</a>`;
  for (let i = 1; i <= totalPages; i++) out += i === page ? `<span class="current">${i}</span>` : `<a href="${href(i)}">${i}</a>`;
  if (page < totalPages) out += `<a href="${href(page + 1)}">Siguientes →</a>`;
  return out + '</nav>';
}

// ---------- Listados (índice, categoría, etiqueta, autor, fecha, búsqueda) ----------
function renderList(ctx, { where = '', params = [], heading = '', description = '', base = '/', page = 1, query = '', home = false }) {
  const per = Math.max(1, Number(ctx.opts.posts_per_page) || 6);
  const t = nowIso();
  const from = `FROM posts p WHERE p.type='post' AND p.${LIVE.replace('published_at', 'p.published_at')} ${where}`;
  const total = get(`SELECT COUNT(*) n ${from}`, t, ...params).n;
  const pages = Math.max(1, Math.ceil(total / per));
  const order = home ? 'p.sticky DESC, p.published_at DESC' : 'p.published_at DESC';
  const posts = all(`SELECT p.* ${from} ORDER BY ${order} LIMIT ? OFFSET ?`, t, ...params, per, (page - 1) * per);
  if (page > 1 && !posts.length) return render404(ctx);
  const head = heading ? `<header class="archive-header"><h1 class="archive-title">${heading}</h1>${description ? `<div class="archive-description">${description}</div>` : ''}</header>` : '';
  const body = head + (posts.length
    ? `<div class="post-grid">${posts.map(card).join('')}</div>${pagination(page, pages, base, query)}`
    : `<div class="no-results"><p>${ctx.query.s ? 'Lo sentimos, nada coincide con tus términos de búsqueda. Prueba con otras palabras.' : 'Todavía no hay nada publicado aquí.'}</p>${searchForm(ctx.query.s || '')}</div>`);
  return { status: 200, html: layout(ctx, { title: heading ? heading.replace(/<[^>]+>/g, '') : '', body, bodyClass: home ? 'home blog' : 'archive' }) };
}

// ---------- Comentarios ----------
function commentsSection(ctx, p) {
  const list = all("SELECT * FROM comments WHERE post_id = ? AND status = 'approved' ORDER BY created ASC", p.id);
  const pendingId = Number(ctx.query.unapproved || 0);
  const pending = pendingId ? get("SELECT * FROM comments WHERE id = ? AND post_id = ? AND status = 'pending'", pendingId, p.id) : null;
  if (pending) list.push({ ...pending, _pending: true });
  const byParent = {};
  for (const c of list) (byParent[c.parent_id] ||= []).push(c);
  const open = p.comment_status === 'open';
  const one = (c, depth) => {
    const author = c.author_url ? `<a href="${esc(c.author_url)}" rel="nofollow ugc">${esc(c.author_name)}</a>` : esc(c.author_name);
    const initials = esc((c.author_name || '?').trim().charAt(0).toUpperCase());
    return `<li class="comment" id="comment-${c.id}"><article>
      <header class="comment-meta"><span class="avatar" aria-hidden="true">${initials}</span><b>${author}</b>
      <a class="comment-date" href="#comment-${c.id}">${formatDate(c.created)}</a></header>
      ${c._pending ? '<p class="moderation">Tu comentario está esperando moderación.</p>' : ''}
      <div class="comment-content">${autop(c.content)}</div>
      ${open && depth < 3 && !c._pending ? `<button class="reply-link" type="button" data-reply="${c.id}" data-name="${esc(c.author_name)}">Responder</button>` : ''}
    </article>${byParent[c.id] ? `<ol class="children">${byParent[c.id].map((x) => one(x, depth + 1)).join('')}</ol>` : ''}</li>`;
  };
  const count = list.filter((c) => !c._pending).length;
  const opts = ctx.opts;
  const form = open ? `<div id="respond"><h3 class="reply-title">Deja una respuesta <small id="cancel-reply" hidden><a href="#respond">Cancelar respuesta</a></small></h3>
    <form method="post" action="${permalink(p)}/comment" class="comment-form">
      ${ctx.user ? `<p class="logged-in-as">Conectado como <b>${esc(ctx.user.display_name || ctx.user.login)}</b>.</p>` : `<p class="comment-notes">Tu dirección de correo no será publicada.${opts.require_name_email ? ' Los campos obligatorios están marcados con *' : ''}</p>`}
      <p><label for="comment">Comentario *</label><textarea id="comment" name="comment" rows="6" required maxlength="65525"></textarea></p>
      ${ctx.user ? '' : `<div class="form-row">
        <p><label for="author">Nombre${opts.require_name_email ? ' *' : ''}</label><input id="author" name="author" ${opts.require_name_email ? 'required' : ''} maxlength="245"></p>
        <p><label for="email">Correo electrónico${opts.require_name_email ? ' *' : ''}</label><input id="email" name="email" type="email" ${opts.require_name_email ? 'required' : ''} maxlength="100"></p>
        <p><label for="url">Web</label><input id="url" name="url" type="url" maxlength="200"></p></div>`}
      <p class="hp" aria-hidden="true"><label>No rellenar <input name="website_hp" tabindex="-1" autocomplete="off"></label></p>
      <input type="hidden" name="parent" id="comment_parent" value="0">
      <p><button type="submit" class="btn">Publicar el comentario</button></p>
    </form></div>
    <script>
    document.addEventListener('click',function(e){var b=e.target.closest('[data-reply]');if(!b)return;
      document.getElementById('comment_parent').value=b.dataset.reply;var r=document.getElementById('respond');
      b.closest('article').after(r);document.getElementById('cancel-reply').hidden=false;
      document.querySelector('.reply-title').firstChild.textContent='Responder a '+b.dataset.name+' ';document.getElementById('comment').focus();});
    document.getElementById('cancel-reply').addEventListener('click',function(e){e.preventDefault();document.getElementById('comment_parent').value=0;
      this.hidden=true;document.querySelector('.reply-title').firstChild.textContent='Deja una respuesta ';document.querySelector('.comments-area').appendChild(document.getElementById('respond'));});
    </script>` : (count ? '<p class="no-comments">Los comentarios están cerrados.</p>' : '');
  if (!open && !count) return '';
  return `<section class="comments-area" id="comments">
    ${count ? `<h2 class="comments-title">${count === 1 ? 'Un comentario' : count + ' comentarios'} en «${esc(p.title)}»</h2>` : ''}
    ${(byParent[0] || []).length ? `<ol class="comment-list">${byParent[0].map((c) => one(c, 1)).join('')}</ol>` : ''}
    ${form}</section>`;
}

// ---------- Publicación / página individual ----------
function renderSingle(ctx, p, { preview = false } = {}) {
  const img = mediaUrl(p.featured_media);
  const isPost = p.type === 'post';
  // Páginas hechas con el constructor visual: ancho completo, sin barra lateral
  if (p.builder) {
    let meta = {};
    try { meta = JSON.parse(p.builder).meta || {}; } catch { /* sin metadatos */ }
    const notice = preview ? '<div class="tb-preview-notice">Vista previa — los cambios aún no se han guardado</div>' : '';
    const head = meta.showTitle ? `<header class="tb-page-head"><div class="tb-container"><h1 class="tb-page-title">${esc(p.title)}</h1></div></header>` : '';
    const editLink = !preview && canEditPost(ctx.user, p) ? `<a href="/admin#/builder/${p.id}">✎ Editar con el constructor</a>` : '';
    return { status: 200, html: layout(ctx, { title: p.title, body: `${notice}${head}<div class="tb-page">${p.content}</div>`, bodyClass: 'tb-builder-page', editLink, fullBleed: true, bare: meta.template === 'canvas' }) };
  }
  let extra = '';
  if (isPost) {
    const tags = postTerms(p.id, 'post_tag');
    const author = userById(p.author_id);
    const t = nowIso();
    const prev = preview ? null : get(`SELECT title, slug FROM posts WHERE type='post' AND ${LIVE} AND published_at < ? ORDER BY published_at DESC LIMIT 1`, t, p.published_at);
    const next = preview ? null : get(`SELECT title, slug FROM posts WHERE type='post' AND ${LIVE} AND published_at > ? ORDER BY published_at ASC LIMIT 1`, t, p.published_at);
    extra = `${tags.length ? `<footer class="entry-footer"><span class="tags-label">Etiquetas:</span> ${tags.map((x) => `<a class="tag" href="/tag/${esc(x.slug)}">#${esc(x.name)}</a>`).join(' ')}</footer>` : ''}
      ${author && author.bio ? `<div class="author-bio"><span class="avatar big">${esc((author.display_name || author.login).charAt(0).toUpperCase())}</span><div><h2>Publicado por ${esc(author.display_name || author.login)}</h2><p>${esc(author.bio)}</p><a href="/author/${esc(author.login)}">Ver todas las publicaciones</a></div></div>` : ''}
      ${prev || next ? `<nav class="post-navigation">${prev ? `<a class="prev" href="/${esc(prev.slug)}"><small>Anterior</small>${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="next" href="/${esc(next.slug)}"><small>Siguiente</small>${esc(next.title)}</a>` : ''}</nav>` : ''}`;
  }
  const notice = preview ? '<div class="preview-notice">Vista previa — este contenido aún no se ha guardado/publicado.</div>' : '';
  const body = `${notice}<article class="entry single ${p.type}">
    <header class="entry-header">${isPost ? catLinks(p) : ''}<h1 class="entry-title">${esc(p.title || '(sin título)')}</h1>${isPost ? entryMeta(p) : ''}</header>
    ${img ? `<figure class="featured"><img src="${esc(img)}" alt=""></figure>` : ''}
    <div class="entry-content">${p.content}</div>
    ${extra}
  </article>${preview ? '' : commentsSection(ctx, p)}`;
  const editLink = !preview && canEditPost(ctx.user, p) ? `<a href="/admin#/${p.type}/${p.id}">✎ Editar ${isPost ? 'publicación' : 'página'}</a>` : '';
  return { status: 200, html: layout(ctx, { title: p.title, body, bodyClass: `single-${p.type}`, editLink }) };
}

function render404(ctx) {
  const body = `<section class="error-404"><h1 class="entry-title">¡Vaya! No se puede encontrar esa página.</h1>
    <p>Parece que no hay nada en esta ubicación. ¿Quizás quieras probar con una búsqueda?</p>${searchForm()}</section>`;
  return { status: 404, html: layout(ctx, { title: 'Página no encontrada', body, bodyClass: 'error404' }) };
}

function renderFeed(opts, origin) {
  const posts = all(`SELECT * FROM posts WHERE type='post' AND ${LIVE} ORDER BY published_at DESC LIMIT 20`, nowIso());
  const x = (s) => esc(s);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<title>${x(opts.blogname)}</title><link>${x(origin)}</link><description>${x(opts.blogdescription)}</description><language>es</language>
${posts.map((p) => `<item><title>${x(p.title)}</title><link>${x(origin + permalink(p))}</link><guid>${x(origin + '/?p=' + p.id)}</guid>
<pubDate>${new Date(p.published_at).toUTCString()}</pubDate><description>${x(makeExcerpt(p))}</description>
<content:encoded><![CDATA[${String(p.content).replace(/]]>/g, ']]]]><![CDATA[>')}]]></content:encoded></item>`).join('\n')}
</channel></rss>`;
}

module.exports = { layout, renderList, renderSingle, render404, renderFeed, sidebar, resolveMenu };
