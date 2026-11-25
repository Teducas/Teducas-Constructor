'use strict';
/* Teducas — escritorio de administración (SPA sin dependencias) */

// ================= utilidades =================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return localStorage.getItem('prensa:' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('prensa:' + k, v); } catch { /* sin almacenamiento */ } },
};
let ME = null;
const can = (cap) => !!ME && ME.caps.includes(cap);

async function api(method, path, body) {
  const opts = { method, headers: { 'X-Prensa': '1' } };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch(path, opts);
  if (r.status === 401) { location.href = '/login?redirect_to=' + encodeURIComponent('/admin' + location.hash); throw new Error('auth'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Error ' + r.status);
  return data;
}

function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/media');
    x.setRequestHeader('X-Prensa', '1');
    x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    x.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    x.upload.onprogress = (e) => onProgress && e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* */ } x.status < 300 ? resolve(d) : reject(new Error(d.error || 'Error al subir el archivo')); };
    x.onerror = () => reject(new Error('Error de red al subir el archivo'));
    x.send(file);
  });
}

function toast(html, type = 'success', ms = 4500) {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = `<span>${html}</span><button aria-label="Cerrar">×</button>`;
  t.querySelector('button').onclick = () => t.remove();
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}
const errToast = (e) => { if (e.message !== 'auth') toast(esc(e.message), 'error', 7000); };

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtMonth = (ym) => new Date(ym + '-15').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const initial = (s) => esc(String(s || '?').trim().charAt(0).toUpperCase());
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const ICONS = {
  dashboard: '<path d="M3 13a9 9 0 0 1 18 0"/><path d="m12 13 4-4"/><path d="M3 17h18"/>',
  posts: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  media: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  pages: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/>',
  comments: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  appearance: '<path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7l3 2.7"/>',
  sidebar: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>',
  more: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
  up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  paragraph: '<path d="M13 4v16M17 4v16M19 4H9.5a4.5 4.5 0 0 0 0 9H13"/>',
  heading: '<path d="M6 4v16M18 4v16M6 12h12"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  quote: '<path d="M3 21c3 0 7-1 7-8V5H3v7h4c0 3.5-2 5-4 5zM14 21c3 0 7-1 7-8V5h-7v7h4c0 3.5-2 5-4 5z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  separator: '<path d="M3 12h18"/><path d="M8 7h8M8 17h8" opacity=".4"/>',
  button: '<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8"/>',
  html: '<path d="m18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  collapse: '<path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/>',
  drag: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  desktop: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  tablet: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
  mobile: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M12 18h.01"/>',
  align: '<path d="M21 6H3M17 12H7M19 18H5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
};
// ---------- modo claro / oscuro del panel ----------
const THEME_KEY = 'teducas:admin-theme';
const THEME_LABEL = { auto: 'Automático (según el sistema)', light: 'Claro', dark: 'Oscuro' };
const themePref = () => { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; } };
function applyTheme() {
  const p = themePref();
  document.documentElement.dataset.theme = p === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : p;
  $$('[data-theme-toggle]').forEach((b) => { b.innerHTML = icon(p === 'auto' ? 'auto' : p === 'light' ? 'sun' : 'moon'); b.title = `Tema: ${THEME_LABEL[p]}. Clic para cambiar`; b.setAttribute('aria-label', b.title); });
}
function cycleTheme() {
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[themePref()];
  try { localStorage.setItem(THEME_KEY, next); } catch { /* sin almacenamiento */ }
  applyTheme();
  toast(`Tema: ${THEME_LABEL[next]}`, 'info', 1600);
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (themePref() === 'auto') applyTheme(); });
const themeButton = () => '<button type="button" class="icon-btn theme-toggle" data-theme-toggle></button>';

const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

// ================= estructura y navegación =================
const NAV = [
  { id: 'dashboard', group: 'Contenido', label: 'Inicio', icon: 'dashboard', sub: [['Inicio', '#/']] },
  { id: 'posts', group: 'Contenido', label: 'Publicaciones', icon: 'posts', cap: 'edit_posts', sub: [['Todas', '#/posts'], ['Nueva publicación', '#/post-new'], ['Categorías', '#/categories', 'manage_terms'], ['Etiquetas', '#/tags', 'manage_terms']] },
  { id: 'pages', group: 'Contenido', label: 'Páginas', icon: 'pages', cap: 'edit_pages', sub: [['Todas', '#/pages'], ['Nueva página', '#/builder-new']] },
  { id: 'courses', group: 'Contenido', label: 'Cursos', icon: 'course', cap: 'manage_courses', sub: [['Todos los cursos', '#/courses'], ['Nuevo curso', '#/course-new'], ['Ventas', '#/orders']] },
  { id: 'media', group: 'Contenido', label: 'Biblioteca', icon: 'media', cap: 'upload', sub: [['Todos los archivos', '#/media'], ['Subir archivos', '#/media?upload=1']] },
  { id: 'comments', group: 'Contenido', label: 'Comentarios', icon: 'comments', cap: 'moderate_comments', sub: [['Comentarios', '#/comments']] },
  { id: 'appearance', group: 'Sitio', label: 'Diseño', icon: 'appearance', cap: 'manage_options', sub: [['Estudio de diseño', '#/customize'], ['Navegación', '#/menus']] },
  { id: 'users', group: 'Sitio', label: 'Equipo', icon: 'users', cap: 'manage_users', sub: [['Miembros', '#/users'], ['Invitar miembro', '#/user-new'], ['Mi perfil', '#/profile']] },
  { id: 'profile', group: 'Sitio', label: 'Mi perfil', icon: 'profile', notCap: 'manage_users', sub: [['Mi perfil', '#/profile']] },
  { id: 'settings', group: 'Sitio', label: 'Configuración', icon: 'settings', cap: 'manage_options', sub: [['General', '#/settings/general'], ['Lectura', '#/settings/reading'], ['Comentarios', '#/settings/discussion'], ['Pagos', '#/settings/payments', 'manage_payments']] },
];
const SECTION_OF = [
  [/^\/(posts|post-new|post\/|categories|tags)/, 'posts'], [/^\/media/, 'media'], [/^\/(pages|page-new|page\/|builder)/, 'pages'], [/^\/(courses|course-new|course\/|orders)/, 'courses'],
  [/^\/comments/, 'comments'], [/^\/(customize|menus)/, 'appearance'], [/^\/(users|user-new|user\/)/, 'users'],
  [/^\/profile/, 'users'], [/^\/settings/, 'settings'],
];

function renderShell() {
  const name = ME.display_name || ME.login;
  const items = NAV.filter((n) => (!n.cap || can(n.cap)) && (!n.notCap || !can(n.notCap)));
  let lastGroup = '';
  const ROLE = { administrator: 'Administración', editor: 'Edición', author: 'Autoría', contributor: 'Colaboración', subscriber: 'Lector' };
  document.body.innerHTML = `
  <aside id="adminmenu" aria-label="Menú principal">
    <a class="side-brand" href="#/" aria-label="Teducas — inicio"><img class="brand-full" src="/assets/teducas-logo.webp" alt=""><span class="brand-mark"></span></a>
    <nav class="side-nav">
    ${items.map((n) => {
      const subs = n.sub.filter((s) => !s[2] || can(s[2]));
      const head = n.group !== lastGroup ? `<div class="nav-group">${n.group}</div>` : '';
      lastGroup = n.group;
      return `${head}<div class="menu-top" data-section="${n.id}"><a class="menu-link" href="${subs[0][1]}" title="${n.label}">${icon(n.icon)}<span class="menu-label">${n.label}</span>${n.id === 'comments' && ME.pending ? `<span class="badge" id="menu-pending">${ME.pending}</span>` : ''}</a>
      ${subs.length > 1 ? `<div class="submenu"><div class="submenu-title">${n.label}</div>${subs.map((s) => `<a href="${s[1]}">${s[0]}</a>`).join('')}</div>` : ''}</div>`;
    }).join('')}
    </nav>
    <div class="side-foot">
      <a class="side-user" href="#/profile"><span class="avatar">${initial(name)}</span><span class="menu-label"><b>${esc(name)}</b><small>${ROLE[ME.role] || ''}</small></span></a>
      <div class="side-actions"><button class="icon-btn" data-collapse title="Contraer menú">${icon('collapse')}</button><button class="icon-btn" data-logout title="Cerrar sesión">${icon('logout')}</button></div>
    </div>
  </aside>
  <div id="content">
    <header class="topbar">
      <button class="icon-btn tb-burger" aria-label="Mostrar menú" data-burger>${icon('menu')}</button>
      <div class="crumb"><span class="crumb-site">${esc(ME.site.name)}</span><span class="crumb-sep">/</span><b id="crumb"></b></div>
      <div class="topbar-actions">
        ${themeButton()}
        <a class="pill-link ab-site" href="/" target="_blank" rel="noopener">${icon('external')}<span>Ver sitio</span></a>
        ${can('moderate_comments') ? `<a class="icon-btn bell" href="#/comments?status=pending" title="Comentarios por revisar">${icon('bell')}<span class="dot-count" id="ab-pending" ${ME.pending ? '' : 'hidden'}>${ME.pending}</span></a>` : ''}
        ${can('edit_posts') ? `<div class="create has-menu" tabindex="0"><span class="button button-primary">${icon('plus')}Crear</span><div class="ab-menu">
          <a href="#/post-new">${icon('posts')}Publicación</a>${can('edit_pages') ? `<a href="#/builder-new">${icon('pages')}Página</a>` : ''}${can('manage_courses') ? `<a href="#/course-new">${icon('course')}Curso</a>` : ''}${can('upload') ? `<a href="#/media?upload=1">${icon('media')}Archivo</a>` : ''}${can('manage_users') ? `<a href="#/user-new">${icon('users')}Miembro</a>` : ''}</div></div>` : ''}
      </div>
    </header>
    <div id="view"></div>
  </div>
  <div class="scrim" data-burger></div>
  <div id="toasts" aria-live="polite"></div>`;
  if (store.get('folded') === '1') document.body.classList.add('folded');
  applyTheme();
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-theme-toggle]')) { cycleTheme(); return; }
    if (e.target.closest('[data-logout]')) {
      e.preventDefault();
      await api('POST', '/api/logout').catch(() => {});
      location.href = '/login?loggedout=1';
    } else if (e.target.closest('[data-collapse]')) {
      document.body.classList.toggle('folded');
      store.set('folded', document.body.classList.contains('folded') ? '1' : '0');
    } else if (e.target.closest('[data-burger]')) {
      document.body.classList.toggle('menu-open');
    } else if (e.target.closest('#adminmenu a')) {
      document.body.classList.remove('menu-open');
    }
  });
}

function highlightMenu(path) {
  let section = 'dashboard';
  for (const [re, id] of SECTION_OF) if (re.test(path)) { section = id; break; }
  if (section === 'users' && !can('manage_users')) section = 'profile';
  $$('#adminmenu .menu-top').forEach((m) => m.classList.toggle('current', m.dataset.section === section));
  const nav = NAV.find((n) => n.id === section);
  if ($('#crumb')) $('#crumb').textContent = nav ? nav.label : '';
  const h = location.hash || '#/';
  $$('#adminmenu .submenu a').forEach((a) => a.classList.toggle('current', a.getAttribute('href') === h || (a.getAttribute('href') === h.split('?')[0] && !h.includes('upload=1'))));
}

async function refreshPending() {
  if (!can('moderate_comments')) return;
  const r = await api('GET', '/api/me').catch(() => null);
  if (!r) return;
  ME.pending = r.pending;
  const ab = $('#ab-pending'); if (ab) { ab.textContent = r.pending; ab.hidden = !r.pending; }
  let badge = $('#menu-pending');
  if (!badge && r.pending) { $('[data-section="comments"] .menu-link').insertAdjacentHTML('beforeend', `<span class="badge" id="menu-pending">${r.pending}</span>`); badge = $('#menu-pending'); }
  if (badge) { badge.textContent = r.pending; badge.hidden = !r.pending; }
}

function parseHash() {
  const h = location.hash.slice(1) || '/';
  const [p, qs = ''] = h.split('?');
  return { path: p || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}
const ROUTES = [
  [/^\/$/, (m, q) => Dashboard(q)],
  [/^\/posts$/, (m, q) => PostList('post', q)],
  [/^\/pages$/, (m, q) => PostList('page', q)],
  [/^\/post-new$/, () => Editor('post', null)],
  [/^\/page-new$/, () => Editor('page', null)],
  [/^\/builder-new$/, () => Builder(null)],
  [/^\/courses$/, (m, q) => Courses(q)],
  [/^\/course-new$/, () => CourseEdit(null)],
  [/^\/course\/(\d+)$/, (m, q) => CourseEdit(Number(m[1]), q)],
  [/^\/orders$/, (m, q) => Orders(q)],
  [/^\/settings\/payments$/, (m, q) => PaymentSettings(q)],
  [/^\/builder\/(\d+)$/, (m) => Builder(Number(m[1]))],
  [/^\/post\/(\d+)$/, (m) => Editor('post', Number(m[1]))],
  [/^\/page\/(\d+)$/, (m) => Editor('page', Number(m[1]))],
  [/^\/categories$/, (m, q) => Terms('category', q)],
  [/^\/tags$/, (m, q) => Terms('post_tag', q)],
  [/^\/media$/, (m, q) => Media(q)],
  [/^\/comments$/, (m, q) => Comments(q)],
  [/^\/menus$/, () => Menus()],
  [/^\/customize$/, () => Customize()],
  [/^\/users$/, (m, q) => Users(q)],
  [/^\/user-new$/, () => UserForm(null)],
  [/^\/user\/(\d+)$/, (m) => UserForm(Number(m[1]))],
  [/^\/profile$/, () => UserForm('me')],
  [/^\/settings\/(general|reading|discussion)$/, (m) => Settings(m[1])],
];
let current = {};
let lastHash = location.hash;
let navToken = 0;
const TITLES = { '/': 'Panel', '/posts': 'Publicaciones', '/pages': 'Páginas', '/media': 'Biblioteca', '/comments': 'Comentarios', '/categories': 'Categorías', '/tags': 'Etiquetas', '/menus': 'Menús', '/customize': 'Personalizar', '/users': 'Equipo', '/profile': 'Perfil', '/courses': 'Cursos', '/orders': 'Ventas', '/settings/payments': 'Pagos' };

async function router() {
  if (current.isDirty && current.isDirty() && !confirm('Hay cambios sin guardar. ¿Seguro que quieres salir de esta pantalla?')) {
    history.replaceState(null, '', lastHash || '#/');
    return;
  }
  if (current.cleanup) current.cleanup();
  current = {};
  lastHash = location.hash;
  const token = ++navToken;
  const { path, query } = parseHash();
  document.body.classList.remove('fullscreen', 'customizing', 'menu-open');
  highlightMenu(path);
  refreshPending();
  document.title = `${TITLES[path] || 'Panel'} · ${ME.site.name}`;
  for (const [re, fn] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    $('#view').innerHTML = '<div class="wrap"><div class="loading"><span class="spinner"></span></div></div>';
    try {
      const r = await fn(m, query);
      if (token !== navToken) { if (r && r.cleanup) r.cleanup(); return; }
      if (r) current = r;
    } catch (e) {
      if (e.message !== 'auth' && token === navToken) $('#view').innerHTML = `<div class="wrap"><div class="notice notice-error"><p>${esc(e.message)}</p></div></div>`;
    }
    window.scrollTo(0, 0);
    return;
  }
  $('#view').innerHTML = '<div class="wrap"><h1>Página no encontrada</h1><p><a href="#/">Volver al escritorio</a></p></div>';
}
const reload = () => { current = {}; router(); };
function mount(cls = 'wrap') {
  const el = document.createElement('div');
  el.className = cls;
  $('#view').replaceChildren(el);
  return el;
}
const go = (hash) => { if (location.hash === hash) reload(); else location.hash = hash; };
const qs = (base, q) => { const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null && v !== undefined)); const s = p.toString(); return base + (s ? '?' + s : ''); };

function pager(page, pages, total, link) {
  const P = (n, label, dis) => (dis ? `<span class="pg disabled">${label}</span>` : `<a class="pg" href="${link(n)}">${label}</a>`);
  return `<div class="tablenav-pages"><span class="displaying-num">${total} ${total === 1 ? 'elemento' : 'elementos'}</span>
    ${pages > 1 ? `${P(1, '«', page <= 1)}${P(page - 1, '‹', page <= 1)}<span class="paging-text">${page} de ${pages}</span>${P(page + 1, '›', page >= pages)}${P(pages, '»', page >= pages)}` : ''}</div>`;
}

// ================= escritorio =================
async function Dashboard(q) {
  const root = mount();
  const d = await api('GET', '/api/dashboard');
  const welcome = can('manage_options') && (q.welcome || store.get('welcome') !== 'hidden');
  const hour = new Date().getHours();
  const hello = hour < 13 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
  const tile = (href, n, label, ico, hl = false) => `<a class="stat${hl ? ' hl' : ''}" href="${href}"><span class="stat-ico">${icon(ico)}</span><b>${n}</b><span>${label}</span></a>`;
  root.innerHTML = `
  <section class="hero">
    <div class="hero-text"><p class="eyebrow">${new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h1>${hello}, ${esc((ME.display_name || ME.login).split(' ')[0])}.</h1><p class="lead">Esto es lo que está pasando en <b>${esc(ME.site.name)}</b>.</p></div>
    <div class="hero-actions">${can('edit_posts') ? `<a class="button button-primary button-large" href="#/post-new">${icon('plus')}Nueva publicación</a>` : ''}<a class="button button-large" href="/" target="_blank">${icon('external')}Ver sitio</a></div>
  </section>
  <div class="stat-row">
    ${tile(can('edit_posts') ? '#/posts' : '/', d.posts, d.posts === 1 ? 'publicación' : 'publicaciones', 'posts')}
    ${can('edit_pages') ? tile('#/pages', d.pages, d.pages === 1 ? 'página' : 'páginas', 'pages') : ''}
    ${tile(can('moderate_comments') ? '#/comments' : '/', d.comments, 'comentarios', 'comments')}
    ${can('moderate_comments') ? tile('#/comments?status=pending', d.pending, 'por revisar', 'bell', d.pending > 0) : ''}
    ${can('upload') ? tile('#/media', d.media, d.media === 1 ? 'archivo' : 'archivos', 'media') : ''}
  </div>
  ${welcome ? `<section class="welcome-panel">
    <div class="welcome-head"><div><p class="eyebrow">Primeros pasos</p><h2>Deja tu sitio listo en tres pasos</h2></div><button class="button-link" data-close-welcome>Ocultar</button></div>
    <ol class="welcome-cols">
      <li><span class="step">1</span><h3>Escribe tu primera publicación</h3><p>Combina texto, imágenes, citas y botones con el editor por bloques.</p><a class="button button-primary" href="#/post-new">Empezar a escribir</a></li>
      <li><span class="step">2</span><h3>Dale tu estilo</h3><p>Ajusta nombre, color y estructura con vista previa en directo.</p><a class="button" href="#/customize">Abrir el estudio</a></li>
      <li><span class="step">3</span><h3>Ordena la navegación</h3><p>Crea páginas como «Cursos» o «Contacto» y colócalas en el menú.</p><a class="button" href="#/menus">Editar navegación</a></li>
    </ol></section>` : ''}
  <div class="dash-grid">
    <section class="postbox"><h2>Actividad</h2>
      ${d.scheduled.length ? `<h3>Programadas próximamente</h3><ul class="activity">${d.scheduled.map((p) => `<li><span>${fmtDateTime(p.published_at)}</span><a href="#/post/${p.id}">${esc(p.title || '(sin título)')}</a></li>`).join('')}</ul>` : ''}
      <h3>Publicadas recientemente</h3>
      <ul class="activity">${d.recent.map((p) => `<li><span>${fmtDate(p.published_at)}</span><a href="${can('edit_posts') ? '#/post/' + p.id : '/' + esc(p.slug)}">${esc(p.title || '(sin título)')}</a></li>`).join('') || '<li class="muted">Aún no hay publicaciones publicadas.</li>'}</ul>
      <h3>Comentarios recientes</h3>
      <ul class="activity-comments">${d.recent_comments.map((c) => `<li class="${c.status === 'pending' ? 'unapproved' : ''}"><span class="avatar">${initial(c.author_name)}</span><div><p>De <b>${esc(c.author_name)}</b> en <a href="/${esc(c.slug)}#comment-${c.id}" target="_blank">${esc(c.title)}</a>${c.status === 'pending' ? ' <span class="post-state">[Pendiente]</span>' : ''}</p><p class="excerpt">${esc(c.content.slice(0, 140))}</p></div></li>`).join('') || '<li class="muted">Sin comentarios todavía.</li>'}</ul>
    </section>
    ${can('edit_posts') ? `<section class="postbox"><h2>Idea rápida</h2>
      <form id="quick-draft" class="form-stack">
        <label>Título<input name="title" autocomplete="off"></label>
        <label>Contenido<textarea name="content" rows="4" placeholder="¿Qué se te está ocurriendo?"></textarea></label>
        <div><button class="button button-primary">Guardar borrador</button></div>
      </form>
      ${d.drafts.length ? `<h3>Tus borradores recientes <a href="#/posts?status=draft">Ver todos (borradores)</a></h3><ul class="drafts">${d.drafts.map((x) => `<li><a href="#/${x.type}/${x.id}">${esc(x.title || '(sin título)')}</a> <time>${fmtDate(x.modified)}</time><p>${esc(x.content)}</p></li>`).join('')}</ul>` : ''}
    </section>` : ''}
  </div>`;
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-welcome]')) { store.set('welcome', 'hidden'); $('.welcome-panel', root).remove(); }
  });
  const qd = $('#quick-draft', root);
  if (qd) qd.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(qd);
    const content = String(f.get('content')).trim().split(/\n{2,}/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    if (!f.get('title') && !content) return;
    try { await api('POST', '/api/posts', { type: 'post', title: f.get('title'), content, status: 'draft' }); toast('Borrador guardado.'); reload(); } catch (err) { errToast(err); }
  });
}

// ================= listados de publicaciones y páginas =================
async function PostList(type, q) {
  const root = mount();
  const isPage = type === 'page';
  const L = isPage
    ? { plural: 'Páginas', new: '#/builder-new', base: '#/pages', edit: '#/page/', one: 'página' }
    : { plural: 'Publicaciones', new: '#/post-new', base: '#/posts', edit: '#/post/', one: 'publicación' };
  const params = new URLSearchParams(Object.entries({ type, ...q }).filter(([, v]) => v !== ''));
  const [data, cats] = await Promise.all([api('GET', '/api/posts?' + params), isPage ? [] : api('GET', '/api/terms?taxonomy=category')]);
  const status = q.status || (q.author ? 'mine' : 'all');
  const page = Number(q.page) || 1;
  const link = (changes) => qs(L.base, { ...q, page: '', ...changes });
  const STAT = [['all', 'Todos'], ['mine', 'Míos'], ['publish', 'Publicadas'], ['future', 'Programadas'], ['draft', 'Borradores'], ['pending', 'Pendientes'], ['private', 'Privadas'], ['trash', 'Papelera']];
  const STATE = { draft: 'Borrador', pending: 'Pendiente', private: 'Privada', future: 'Programada' };
  const sortLink = (col) => { const asc = q.orderby === col && q.order === 'asc'; return link({ orderby: col, order: asc ? 'desc' : 'asc' }); };
  const sortCls = (col) => (q.orderby === col ? `sorted ${q.order === 'asc' ? 'asc' : 'desc'}` : 'sortable');
  const inTrash = status === 'trash';

  const row = (p) => {
    const st = STATE[p.status];
    const actions = inTrash
      ? `<a href="#" data-act="restore">Restaurar</a> | <a href="#" class="delete" data-act="delete">Borrar permanentemente</a>`
      : isPage
        ? `<a href="#/builder/${p.id}"><b>Editar con el constructor</b></a>${p.has_builder ? '' : ` | <a href="${L.edit}${p.id}">Editor de bloques</a>`} | <a href="#" class="delete" data-act="trash">Papelera</a> | <a href="${esc(p.link)}" target="_blank">${p.status === 'publish' ? 'Ver' : 'Vista previa'}</a>`
        : `<a href="${L.edit}${p.id}">Editar</a> | <a href="#" class="delete" data-act="trash">Papelera</a> | <a href="${esc(p.link)}" target="_blank">${p.status === 'publish' ? 'Ver' : 'Vista previa'}</a>`;
    const editHref = `${L.edit}${p.id}`;
    const dateLabel = p.status === 'publish' ? 'Publicada' : p.status === 'future' ? 'Programada' : 'Última modificación';
    return `<tr data-id="${p.id}" class="status-${p.status}">
      <th class="check-column"><input type="checkbox" value="${p.id}" aria-label="Seleccionar ${esc(p.title)}"></th>
      <td class="column-title column-primary"><strong>${isPage && p.parent_id ? '— ' : ''}${inTrash ? esc(p.title || '(sin título)') : `<a class="row-title" href="${isPage ? `#/builder/${p.id}` : editHref}">${esc(p.title || '(sin título)')}</a>`}${st ? ` — <span class="post-state">${st}</span>` : ''}${p.has_builder ? ' <span class="post-state builder">Constructor</span>' : ''}${p.sticky ? ' — <span class="post-state">Fijada</span>' : ''}</strong>
        <div class="row-actions">${actions}</div></td>
      <td class="column-author"><a href="${link({ author: p.author_id, status: '' })}">${esc(p.author_name)}</a></td>
      ${isPage ? '' : `<td class="column-categories">${p.categories.map((c) => `<a href="${link({ category: c.id })}">${esc(c.name)}</a>`).join(', ') || '—'}</td>
      <td class="column-tags">${p.tags.map((t) => esc(t.name)).join(', ') || '—'}</td>`}
      <td class="column-comments"><span class="comment-bubble${p.comment_count ? '' : ' zero'}">${p.comment_count}</span></td>
      <td class="column-date">${dateLabel}<br>${fmtDateTime(p.status === 'draft' || p.status === 'pending' ? p.modified : p.published_at)}</td>
    </tr>`;
  };
  const cols = isPage ? 5 : 7;
  root.innerHTML = `
  <div class="page-head"><h1>${L.plural}</h1><a class="page-title-action" href="${L.new}">Añadir nueva ${L.one}</a></div>
  ${q.search ? `<p class="subtitle">Resultados de búsqueda de: <b>${esc(q.search)}</b></p>` : ''}
  <div class="list-head">
    <ul class="subsubsub">${STAT.filter(([k]) => k === 'all' || k === 'mine' || data.counts[k]).map(([k, label]) => {
      const n = k === 'mine' ? data.counts.mine : data.counts[k] || 0;
      if (k === 'mine' && (n === data.counts.all || !n)) return '';
      const href = k === 'mine' ? qs(L.base, { author: ME.id }) : qs(L.base, { status: k === 'all' ? '' : k });
      return `<li><a href="${href}" class="${status === k ? 'current' : ''}">${label} <span class="count">(${n})</span></a></li>`;
    }).join('')}</ul>
    <form class="search-box" data-search><input type="search" name="search" value="${esc(q.search || '')}" aria-label="Buscar ${L.plural.toLowerCase()}"><button class="button">Buscar ${L.plural.toLowerCase()}</button></form>
  </div>
  <div class="tablenav">
    <div class="actions"><select data-bulk aria-label="Acciones"><option value="">Acciones</option>
      ${inTrash ? '<option value="restore">Restaurar</option><option value="delete">Borrar permanentemente</option>' : '<option value="trash">Enviar a la papelera</option>' + (can('publish') ? '<option value="publish">Publicar</option>' : '') + '<option value="draft">Pasar a borrador</option>'}
      </select><button class="button" data-apply>Aplicar</button></div>
    <div class="actions">
      <select data-filter="month" aria-label="Filtrar por fecha"><option value="">Todas las fechas</option>${data.months.map((m) => `<option value="${m}" ${q.month === m ? 'selected' : ''}>${fmtMonth(m)}</option>`).join('')}</select>
      ${isPage ? '' : `<select data-filter="category" aria-label="Filtrar por categoría"><option value="">Todas las categorías</option>${cats.map((c) => `<option value="${c.id}" ${String(q.category) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`}
      <button class="button" data-do-filter>Filtrar</button>
      ${inTrash && data.total ? '<button class="button" data-empty-trash>Vaciar papelera</button>' : ''}
    </div>
    ${pager(page, data.pages, data.total, (n) => link({ page: n }))}
  </div>
  <table class="list-table">
    <thead><tr><td class="check-column"><input type="checkbox" data-check-all aria-label="Seleccionar todo"></td>
      <th class="column-title column-primary ${sortCls('title')}"><a href="${sortLink('title')}">Título</a></th><th class="column-author">Autor</th>
      ${isPage ? '' : '<th class="column-categories">Categorías</th><th class="column-tags">Etiquetas</th>'}
      <th class="column-comments" title="Comentarios">${icon('comments')}</th><th class="column-date ${sortCls('date')}"><a href="${sortLink('date')}">Fecha</a></th></tr></thead>
    <tbody>${data.items.map(row).join('') || `<tr class="no-items"><td colspan="${cols}">No se han encontrado ${L.plural.toLowerCase()}${inTrash ? ' en la papelera' : ''}.</td></tr>`}</tbody>
  </table>
  <div class="tablenav bottom">${pager(page, data.pages, data.total, (n) => link({ page: n }))}</div>`;

  const bulk = async (ids, action) => {
    if (!ids.length) return;
    if (action === 'delete' && !confirm(`Vas a borrar permanentemente ${ids.length} elemento(s). Esta acción no se puede deshacer. ¿Continuar?`)) return;
    try {
      await api('POST', '/api/posts/bulk', { ids, action });
      const msg = { trash: 'movido(s) a la papelera', restore: 'restaurado(s) de la papelera', delete: 'borrado(s) permanentemente', publish: 'publicado(s)', draft: 'pasado(s) a borrador' }[action];
      toast(`${ids.length} ${ids.length === 1 ? 'elemento' : 'elementos'} ${msg}.${action === 'trash' ? ` <a href="#" data-undo="${ids.join(',')}">Deshacer</a>` : ''}`);
      reload();
    } catch (e) { errToast(e); }
  };
  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) { e.preventDefault(); bulk([Number(act.closest('tr').dataset.id)], act.dataset.act); return; }
    if (e.target.closest('[data-apply]')) { const a = $('[data-bulk]', root).value; bulk($$('tbody .check-column input:checked', root).map((i) => Number(i.value)), a); return; }
    if (e.target.closest('[data-do-filter]')) {
      const f = {}; $$('[data-filter]', root).forEach((s) => (f[s.dataset.filter] = s.value));
      go(link(f)); return;
    }
    if (e.target.closest('[data-empty-trash]')) {
      api('GET', `/api/posts?type=${type}&status=trash&per_page=100`).then((r) => bulk(r.items.map((p) => p.id), 'delete'));
    }
  });
  $('[data-check-all]', root).addEventListener('change', (e) => $$('tbody .check-column input', root).forEach((i) => (i.checked = e.target.checked)));
  $('[data-search]', root).addEventListener('submit', (e) => { e.preventDefault(); go(link({ search: e.target.search.value.trim() })); });
}
// "Deshacer" global de los avisos de papelera
document.addEventListener('click', async (e) => {
  const u = e.target.closest('[data-undo]');
  if (!u) return;
  e.preventDefault();
  try { await api('POST', '/api/posts/bulk', { ids: u.dataset.undo.split(',').map(Number), action: 'restore' }); toast('Restaurado como borrador.'); reload(); } catch (err) { errToast(err); }
});

// ================= categorías y etiquetas =================
function termTree(terms) {
  const by = {};
  for (const t of terms) (by[t.parent_id] ||= []).push(t);
  const out = []; const seen = new Set();
  const walk = (pid, depth) => { for (const t of by[pid] || []) { if (seen.has(t.id)) continue; seen.add(t.id); out.push({ ...t, depth }); walk(t.id, depth + 1); } };
  walk(0, 0);
  for (const t of terms) if (!seen.has(t.id)) out.push({ ...t, depth: 0 });
  return out;
}
async function Terms(tax, q) {
  const root = mount();
  const isCat = tax === 'category';
  const L = isCat ? { plural: 'Categorías', one: 'categoría', base: '#/categories', pub: '/category/' } : { plural: 'Etiquetas', one: 'etiqueta', base: '#/tags', pub: '/tag/' };
  const terms = await api('GET', `/api/terms?taxonomy=${tax}${q.search ? '&search=' + encodeURIComponent(q.search) : ''}`);
  const list = isCat && !q.search ? termTree(terms) : terms.map((t) => ({ ...t, depth: 0 }));
  const parentOpts = (sel = 0, exclude = 0) => `<option value="0">Ninguna</option>` + termTree(terms).filter((t) => t.id !== exclude).map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${'&nbsp;&nbsp;&nbsp;'.repeat(t.depth)}${esc(t.name)}</option>`).join('');
  const defaultId = isCat && terms.length ? Math.min(...terms.map((t) => t.id)) : 0;
  const row = (t) => `<tr data-id="${t.id}">
    <th class="check-column">${t.id === defaultId ? '' : `<input type="checkbox" value="${t.id}">`}</th>
    <td class="column-primary"><strong><a class="row-title" href="#" data-edit>${'— '.repeat(t.depth)}${esc(t.name)}</a></strong>
      <div class="row-actions"><a href="#" data-edit>Editar</a>${t.id === defaultId ? '' : ' | <a href="#" class="delete" data-del>Borrar</a>'} | <a href="${L.pub}${esc(t.slug)}" target="_blank">Ver</a></div></td>
    <td>${esc(t.description) || '<span class="muted">—</span>'}</td><td>${esc(t.slug)}</td>
    <td class="num"><a href="#/posts?${isCat ? 'category' : 'search'}=${isCat ? t.id : encodeURIComponent(t.name)}">${t.count}</a></td></tr>`;
  root.innerHTML = `<div class="page-head"><h1>${L.plural}</h1></div>
  <div class="col-wrap">
    <div class="col-left"><h2>Añadir nueva ${L.one}</h2>
      <form id="add-term" class="form-stack">
        <label>Nombre<input name="name" required maxlength="100"><small>El nombre es como aparecerá en tu sitio.</small></label>
        <label>Slug<input name="slug"><small>El «slug» es la versión amigable de la URL del nombre. Suele estar en minúsculas y contiene solo letras, números y guiones.</small></label>
        ${isCat ? `<label>Categoría superior<select name="parent_id">${parentOpts()}</select><small>Las categorías pueden tener jerarquía, como «Jazz» dentro de «Música».</small></label>` : ''}
        <label>Descripción<textarea name="description" rows="4"></textarea><small>La descripción puede mostrarse en el archivo de la ${L.one}.</small></label>
        <div><button class="button button-primary">Añadir nueva ${L.one}</button></div>
      </form>
    </div>
    <div class="col-right">
      <div class="list-head"><span></span><form class="search-box" data-search><input type="search" name="search" value="${esc(q.search || '')}"><button class="button">Buscar ${L.plural.toLowerCase()}</button></form></div>
      <div class="tablenav"><div class="actions"><select data-bulk><option value="">Acciones</option><option value="delete">Borrar</option></select><button class="button" data-apply>Aplicar</button></div><div class="tablenav-pages"><span class="displaying-num">${terms.length} elementos</span></div></div>
      <table class="list-table"><thead><tr><td class="check-column"><input type="checkbox" data-check-all></td><th class="column-primary">Nombre</th><th>Descripción</th><th>Slug</th><th class="num">Cantidad</th></tr></thead>
      <tbody>${list.map(row).join('') || `<tr class="no-items"><td colspan="5">No se han encontrado ${L.plural.toLowerCase()}.</td></tr>`}</tbody></table>
      ${isCat ? `<p class="description">Al borrar una categoría, las publicaciones que solo tenían esa categoría se asignan a la categoría por defecto (<b>${esc(terms.find((t) => t.id === defaultId)?.name || '')}</b>), que no se puede borrar.</p>` : ''}
    </div>
  </div>`;
  $('#add-term', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target)); body.taxonomy = tax;
    try { await api('POST', '/api/terms', body); toast(`${isCat ? 'Categoría añadida' : 'Etiqueta añadida'}.`); reload(); } catch (err) { errToast(err); }
  });
  const del = async (ids) => {
    if (!ids.length || !confirm(`¿Borrar ${ids.length} ${ids.length === 1 ? L.one : L.plural.toLowerCase()}?`)) return;
    try { for (const id of ids) await api('DELETE', '/api/terms/' + id); toast('Borrado.'); reload(); } catch (err) { errToast(err); reload(); }
  };
  root.addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (e.target.closest('[data-del]')) { e.preventDefault(); del([Number(tr.dataset.id)]); }
    else if (e.target.closest('[data-apply]') && $('[data-bulk]', root).value === 'delete') del($$('tbody input:checked', root).map((i) => Number(i.value)));
    else if (e.target.closest('[data-edit]')) {
      e.preventDefault();
      const t = terms.find((x) => x.id === Number(tr.dataset.id));
      tr.outerHTML = `<tr class="inline-edit" data-edit-id="${t.id}"><td colspan="5"><fieldset><legend>Edición rápida</legend>
        <div class="inline-grid"><label>Nombre<input name="name" value="${esc(t.name)}"></label><label>Slug<input name="slug" value="${esc(t.slug)}"></label>
        ${isCat ? `<label>Superior<select name="parent_id">${parentOpts(t.parent_id, t.id)}</select></label>` : ''}
        <label class="wide">Descripción<textarea name="description" rows="2">${esc(t.description)}</textarea></label></div>
        <div class="inline-actions"><button class="button button-primary" data-save-term>Actualizar ${L.one}</button><button class="button" data-cancel>Cancelar</button></div></fieldset></td></tr>`;
      $(`[data-edit-id="${t.id}"] input`, root).focus();
    } else if (e.target.closest('[data-cancel]')) reload();
    else if (e.target.closest('[data-save-term]')) {
      const box = e.target.closest('[data-edit-id]');
      const body = {}; $$('input,select,textarea', box).forEach((i) => (body[i.name] = i.value));
      api('PUT', '/api/terms/' + box.dataset.editId, body).then(() => { toast('Actualizado.'); reload(); }, errToast);
    }
  });
  $('[data-check-all]', root).addEventListener('change', (e) => $$('tbody input[type=checkbox]', root).forEach((i) => (i.checked = e.target.checked)));
  $('[data-search]', root).addEventListener('submit', (e) => { e.preventDefault(); go(qs(L.base, { search: e.target.search.value.trim() })); });
}

// ================= medios =================
function mediaThumb(m) {
  return m.mime.startsWith('image/') ? `<img src="${esc(m.url)}" alt="" loading="lazy">` : `<div class="file-icon">${icon('file')}<span>${esc(m.original_name)}</span></div>`;
}
function dropzone(onFiles, accept = '') {
  const el = document.createElement('div');
  el.className = 'dropzone';
  el.innerHTML = `<p class="dz-title">Arrastra archivos aquí para subirlos</p><p>o</p>
    <label class="button">Seleccionar archivos<input type="file" multiple ${accept ? `accept="${accept}"` : ''} hidden></label>
    <p class="hint">Tamaño máximo de archivo: 25 MB. Formatos: JPG, PNG, GIF, WebP, AVIF, PDF, MP4, WebM, MP3, TXT.</p>`;
  $('input', el).addEventListener('change', (e) => { onFiles([...e.target.files]); e.target.value = ''; });
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('over'); onFiles([...e.dataTransfer.files]); });
  return el;
}
async function uploadMany(files, listEl) {
  const done = [];
  for (const f of files) {
    const item = document.createElement('div');
    item.className = 'upload-item';
    item.innerHTML = `<span class="name">${esc(f.name)}</span><span class="bar"><i></i></span>`;
    listEl && listEl.prepend(item);
    try {
      const m = await uploadFile(f, (p) => ($('i', item).style.width = Math.round(p * 100) + '%'));
      item.classList.add('ok'); $('i', item).style.width = '100%';
      done.push(m);
    } catch (e) { item.classList.add('err'); item.insertAdjacentHTML('beforeend', `<span class="err-msg">${esc(e.message)}</span>`); }
  }
  return done;
}
function mediaDetailsForm(m) {
  return `<div class="att-info"><b>${esc(m.original_name)}</b><span>${fmtDate(m.created)}</span><span>${fmtSize(m.size)} · ${esc(m.mime)}</span>${m.uploader ? `<span>Subido por: ${esc(m.uploader)}</span>` : ''}</div>
    <label>Título<input data-f="title" value="${esc(m.title)}"></label>
    ${m.mime.startsWith('image/') ? `<label>Texto alternativo<textarea data-f="alt" rows="2">${esc(m.alt)}</textarea><small>Describe el propósito de la imagen. Déjalo vacío si es puramente decorativa.</small></label>` : ''}
    <label>URL del archivo<div class="copy-row"><input readonly value="${esc(location.origin + m.url)}"><button type="button" class="button" data-copy>Copiar</button></div></label>`;
}
function bindMediaFields(box, m, onSave) {
  $$('[data-f]', box).forEach((inp) => inp.addEventListener('change', async () => {
    try { const r = await api('PUT', '/api/media/' + m.id, { [inp.dataset.f]: inp.value }); Object.assign(m, r); onSave && onSave(m); toast('Guardado.', 'success', 1800); } catch (e) { errToast(e); }
  }));
  const c = $('[data-copy]', box);
  if (c) c.addEventListener('click', () => { navigator.clipboard?.writeText(location.origin + m.url); c.textContent = '¡Copiado!'; setTimeout(() => (c.textContent = 'Copiar'), 1500); });
}

async function Media(q) {
  const root = mount();
  let items = await api('GET', '/api/media?' + new URLSearchParams({ search: q.search || '', type: q.type || '' }));
  root.innerHTML = `<div class="page-head"><h1>Biblioteca</h1><button class="page-title-action" data-toggle-upload>Añadir nuevo</button></div>
    <div class="uploader" ${q.upload ? '' : 'hidden'}><div class="dz-slot"></div><div class="upload-list"></div></div>
    <div class="media-toolbar">
      <select data-type aria-label="Filtrar por tipo"><option value="">Todos los archivos</option><option value="image" ${q.type === 'image' ? 'selected' : ''}>Imágenes</option><option value="video" ${q.type === 'video' ? 'selected' : ''}>Vídeo</option><option value="audio" ${q.type === 'audio' ? 'selected' : ''}>Audio</option><option value="application" ${q.type === 'application' ? 'selected' : ''}>Documentos</option></select>
      <form class="search-box" data-search><input type="search" name="search" placeholder="Buscar archivos" value="${esc(q.search || '')}"></form>
    </div>
    <div class="media-grid"></div>`;
  const grid = $('.media-grid', root);
  const draw = () => {
    grid.innerHTML = items.map((m) => `<button class="attachment" data-id="${m.id}" title="${esc(m.title)}">${mediaThumb(m)}</button>`).join('') || '<p class="no-media">No hay archivos. Arrastra archivos a esta pantalla para subirlos.</p>';
  };
  draw();
  const onFiles = async (files) => {
    $('.uploader', root).hidden = false;
    const done = await uploadMany(files, $('.upload-list', root));
    if (done.length) { items = [...done, ...items]; draw(); toast(`${done.length} ${done.length === 1 ? 'archivo subido' : 'archivos subidos'}.`); }
  };
  $('.dz-slot', root).replaceWith(dropzone(onFiles));
  root.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); $('.uploader', root).hidden = false; } });
  root.addEventListener('drop', (e) => { if (!e.target.closest('.dropzone') && e.dataTransfer.files.length) { e.preventDefault(); onFiles([...e.dataTransfer.files]); } });
  $('[data-toggle-upload]', root).addEventListener('click', () => { const u = $('.uploader', root); u.hidden = !u.hidden; });
  $('[data-type]', root).addEventListener('change', (e) => go(qs('#/media', { ...q, upload: '', type: e.target.value })));
  $('[data-search]', root).addEventListener('submit', (e) => { e.preventDefault(); go(qs('#/media', { ...q, upload: '', search: e.target.search.value.trim() })); });
  grid.addEventListener('click', (e) => {
    const a = e.target.closest('.attachment');
    if (!a) return;
    const idx = items.findIndex((x) => x.id === Number(a.dataset.id));
    showDetails(idx);
  });
  function showDetails(idx) {
    const m = items[idx];
    const modal = openModal(`Detalles del adjunto`, `<div class="att-details">
      <div class="att-preview">${m.mime.startsWith('image/') ? `<img src="${esc(m.url)}" alt="">` : m.mime.startsWith('video/') ? `<video src="${esc(m.url)}" controls></video>` : m.mime.startsWith('audio/') ? `<audio src="${esc(m.url)}" controls></audio>` : `<div class="file-icon big">${icon('file')}</div>`}</div>
      <div class="att-side form-stack">${mediaDetailsForm(m)}
        <p class="att-links"><a href="${esc(m.url)}" target="_blank">Ver archivo</a> | <a href="#" class="delete" data-del-media>Borrar permanentemente</a></p></div></div>`,
    { wide: true, nav: { prev: idx > 0 ? () => { modal.close(); showDetails(idx - 1); } : null, next: idx < items.length - 1 ? () => { modal.close(); showDetails(idx + 1); } : null } });
    bindMediaFields(modal.el, m);
    $('[data-del-media]', modal.el).addEventListener('click', async (e) => {
      e.preventDefault();
      if (!confirm('Vas a borrar este archivo de tu sitio de forma permanente. Esta acción no se puede deshacer. ¿Continuar?')) return;
      try { await api('DELETE', '/api/media/' + m.id); items.splice(idx, 1); draw(); modal.close(); toast('Archivo borrado.'); } catch (err) { errToast(err); }
    });
  }
}

// Modal genérico
function openModal(title, html, { wide = false, nav = null, footer = '' } = {}) {
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  back.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header><h2>${esc(title)}</h2><div class="modal-tools">${nav ? `<button class="icon-btn" data-prev ${nav.prev ? '' : 'disabled'} aria-label="Anterior">${icon('left')}</button><button class="icon-btn" data-next ${nav.next ? '' : 'disabled'} aria-label="Siguiente">${icon('right')}</button>` : ''}<button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button></div></header>
    <div class="modal-body">${html}</div>${footer ? `<footer>${footer}</footer>` : ''}</div>`;
  document.body.append(back);
  const prevFocus = document.activeElement;
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); prevFocus && prevFocus.focus && prevFocus.focus(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (nav && e.key === 'ArrowLeft' && nav.prev && !e.target.matches('input,textarea')) nav.prev();
    else if (nav && e.key === 'ArrowRight' && nav.next && !e.target.matches('input,textarea')) nav.next();
  };
  document.addEventListener('keydown', onKey, true);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  $('[data-close]', back).addEventListener('click', close);
  if (nav) { $('[data-prev]', back).onclick = () => nav.prev && nav.prev(); $('[data-next]', back).onclick = () => nav.next && nav.next(); }
  setTimeout(() => ($('.modal-body input, .modal-body button, [data-close]', back) || back).focus(), 0);
  return { el: back, close };
}

// Selector de medios (para imagen destacada y bloques de imagen)
function openMediaModal({ title = 'Seleccionar o subir medio', button = 'Seleccionar', type = 'image', onSelect }) {
  let items = []; let selected = null; let tab = 'library';
  const modal = openModal(title, `<div class="mm"><div class="mm-tabs" role="tablist"><button data-tab="upload" role="tab">Subir archivos</button><button data-tab="library" role="tab" class="active">Biblioteca</button></div>
    <div class="mm-body"><div class="mm-main"></div><aside class="mm-side"><p class="muted">Selecciona un archivo para ver sus detalles.</p></aside></div></div>`,
  { wide: true, footer: `<span class="mm-sel muted"></span><button class="button button-primary" data-choose disabled>${esc(button)}</button>` });
  const main = $('.mm-main', modal.el); const side = $('.mm-side', modal.el); const choose = $('[data-choose]', modal.el);
  const drawLib = () => {
    main.innerHTML = `<div class="mm-search"><input type="search" placeholder="Buscar archivos" data-mm-search></div><div class="media-grid small">${items.map((m) => `<button class="attachment${selected && selected.id === m.id ? ' selected' : ''}" data-id="${m.id}">${mediaThumb(m)}${selected && selected.id === m.id ? `<span class="check">${icon('check')}</span>` : ''}</button>`).join('') || '<p class="no-media">No hay archivos todavía. Usa la pestaña «Subir archivos».</p>'}</div>`;
    $('[data-mm-search]', main).addEventListener('input', debounce(async (e) => { items = await api('GET', `/api/media?type=${type}&search=${encodeURIComponent(e.target.value)}`); const v = e.target.value; drawLib(); const s = $('[data-mm-search]', main); s.value = v; s.focus(); }, 300));
  };
  const select = (m) => {
    selected = m; choose.disabled = !m;
    $('.mm-sel', modal.el).textContent = m ? '1 elemento seleccionado' : '';
    side.innerHTML = m ? `<h3>Detalles del adjunto</h3><div class="mm-thumb">${mediaThumb(m)}</div><div class="form-stack">${mediaDetailsForm(m)}</div>` : '';
    if (m) bindMediaFields(side, m);
    drawLib();
  };
  const show = async (t) => {
    tab = t;
    $$('.mm-tabs button', modal.el).forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    if (t === 'upload') {
      main.innerHTML = '<div class="upload-list"></div>';
      main.prepend(dropzone(async (files) => {
        const done = await uploadMany(files, $('.upload-list', main));
        if (done.length) { items = [...done, ...items]; show('library'); select(done[0]); }
      }, type === 'image' ? 'image/*' : ''));
    } else {
      main.innerHTML = '<div class="loading"><span class="spinner"></span></div>';
      items = await api('GET', `/api/media?type=${type}`);
      drawLib();
    }
  };
  modal.el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) show(t.dataset.tab);
    const a = e.target.closest('.attachment'); if (a) select(items.find((m) => m.id === Number(a.dataset.id)));
  });
  modal.el.addEventListener('dblclick', (e) => { if (e.target.closest('.attachment') && selected) { onSelect(selected); modal.close(); } });
  choose.addEventListener('click', () => { if (selected) { onSelect(selected); modal.close(); } });
  show(tab);
  return modal;
}

// ================= comentarios =================
async function Comments(q) {
  const root = mount();
  const data = await api('GET', '/api/comments?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v)));
  const status = q.status || 'all';
  const TABS = [['all', 'Todos'], ['pending', 'Pendientes'], ['approved', 'Aprobados'], ['spam', 'Spam'], ['trash', 'Papelera']];
  const row = (c) => {
    const acts = [];
    if (c.status === 'trash' || c.status === 'spam') acts.push(`<a href="#" data-c="pending">${c.status === 'spam' ? 'No es spam' : 'Restaurar'}</a>`, `<a href="#" class="delete" data-c="delete">Borrar permanentemente</a>`);
    else {
      acts.push(c.status === 'pending' ? `<a href="#" class="approve" data-c="approved">Aprobar</a>` : `<a href="#" class="unapprove" data-c="pending">Desaprobar</a>`);
      acts.push('<a href="#" data-reply>Responder</a>', '<a href="#" data-cedit>Editar</a>', '<a href="#" class="delete" data-c="spam">Spam</a>', '<a href="#" class="delete" data-c="trash">Papelera</a>');
    }
    return `<tr data-id="${c.id}" data-post="${c.post_id}" class="comment-row ${c.status === 'pending' ? 'unapproved' : ''}">
      <th class="check-column"><input type="checkbox" value="${c.id}"></th>
      <td class="column-author"><div class="c-author"><span class="avatar">${initial(c.author_name)}</span><div><b>${esc(c.author_name)}</b>${c.author_url ? `<a href="${esc(c.author_url)}" target="_blank" rel="nofollow">${esc(c.author_url.replace(/^https?:\/\//, ''))}</a>` : ''}${c.author_email ? `<a href="mailto:${esc(c.author_email)}">${esc(c.author_email)}</a>` : ''}</div></div></td>
      <td class="column-comment column-primary">${c.parent_author ? `<p class="in-reply">En respuesta a <a href="/${esc(c.post_slug)}#comment-${c.parent_id}" target="_blank">${esc(c.parent_author)}</a>.</p>` : ''}
        <div class="c-text">${esc(c.content).replace(/\n/g, '<br>')}</div><div class="row-actions">${acts.join(' | ')}</div></td>
      <td class="column-response"><a href="#/${c.post_type}/${c.post_id}"><b>${esc(c.post_title || '(sin título)')}</b></a><br><a href="/${esc(c.post_slug)}" target="_blank">Ver ${c.post_type === 'page' ? 'página' : 'publicación'}</a></td>
      <td class="column-date"><a href="/${esc(c.post_slug)}#comment-${c.id}" target="_blank">${fmtDateTime(c.created)}</a></td></tr>`;
  };
  root.innerHTML = `<div class="page-head"><h1>Comentarios</h1></div>
  <div class="list-head"><ul class="subsubsub">${TABS.map(([k, l]) => `<li><a href="${qs('#/comments', { status: k === 'all' ? '' : k })}" class="${status === k ? 'current' : ''}">${l} <span class="count">(${data.counts[k] || 0})</span></a></li>`).join('')}</ul>
  <form class="search-box" data-search><input type="search" name="search" value="${esc(q.search || '')}"><button class="button">Buscar comentarios</button></form></div>
  <div class="tablenav"><div class="actions"><select data-bulk><option value="">Acciones</option>
    ${status === 'trash' || status === 'spam' ? '<option value="pending">Restaurar</option><option value="delete">Borrar permanentemente</option>' : '<option value="pending">Desaprobar</option><option value="approved">Aprobar</option><option value="spam">Marcar como spam</option><option value="trash">Enviar a la papelera</option>'}
    </select><button class="button" data-apply>Aplicar</button></div>
    ${(status === 'trash' || status === 'spam') && data.items.length ? `<div class="actions"><button class="button" data-empty>Vaciar ${status === 'spam' ? 'spam' : 'papelera'}</button></div>` : ''}
    <div class="tablenav-pages"><span class="displaying-num">${data.items.length} elementos</span></div></div>
  <table class="list-table comments-table"><thead><tr><td class="check-column"><input type="checkbox" data-check-all></td><th class="column-author">Autor</th><th class="column-comment column-primary">Comentario</th><th class="column-response">En respuesta a</th><th class="column-date">Enviado el</th></tr></thead>
  <tbody>${data.items.map(row).join('') || '<tr class="no-items"><td colspan="5">No se han encontrado comentarios.</td></tr>'}</tbody></table>`;
  const setStatus = async (ids, action) => {
    if (!ids.length) return;
    if (action === 'delete' && !confirm('¿Borrar permanentemente? Esta acción no se puede deshacer.')) return;
    try { await api('POST', '/api/comments/bulk', { ids, action }); refreshPending(); reload(); } catch (e) { errToast(e); }
  };
  root.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    const c = tr && data.items.find((x) => x.id === Number(tr.dataset.id));
    const act = e.target.closest('[data-c]');
    if (act) { e.preventDefault(); return setStatus([c.id], act.dataset.c); }
    if (e.target.closest('[data-apply]')) return setStatus($$('tbody input:checked', root).map((i) => Number(i.value)), $('[data-bulk]', root).value);
    if (e.target.closest('[data-empty]')) return setStatus(data.items.map((x) => x.id), 'delete');
    if (e.target.closest('[data-reply]') || e.target.closest('[data-cedit]')) {
      e.preventDefault();
      const isEdit = !!e.target.closest('[data-cedit]');
      $$('.inline-edit', root).forEach((x) => x.remove());
      tr.insertAdjacentHTML('afterend', `<tr class="inline-edit"><td colspan="5"><fieldset><legend>${isEdit ? 'Editar comentario' : `Responder a ${esc(c.author_name)}`}</legend>
        ${isEdit ? `<div class="inline-grid"><label>Nombre<input name="author_name" value="${esc(c.author_name)}"></label><label>Correo<input name="author_email" value="${esc(c.author_email)}"></label><label>Web<input name="author_url" value="${esc(c.author_url)}"></label></div>` : ''}
        <textarea name="content" rows="5" class="full">${isEdit ? esc(c.content) : ''}</textarea>
        <div class="inline-actions"><button class="button button-primary" data-send>${isEdit ? 'Actualizar comentario' : c.status === 'pending' ? 'Aprobar y responder' : 'Responder'}</button><button class="button" data-cancel>Cancelar</button></div></fieldset></td></tr>`);
      const box = tr.nextElementSibling; $('textarea', box).focus();
      $('[data-cancel]', box).onclick = () => box.remove();
      $('[data-send]', box).onclick = async () => {
        const vals = {}; $$('input,textarea', box).forEach((i) => (vals[i.name] = i.value));
        if (!vals.content.trim()) return;
        try {
          if (isEdit) await api('PUT', '/api/comments/' + c.id, vals);
          else await api('POST', '/api/comments', { post_id: c.post_id, parent_id: c.id, content: vals.content });
          toast(isEdit ? 'Comentario actualizado.' : 'Respuesta publicada.'); refreshPending(); reload();
        } catch (err) { errToast(err); }
      };
    }
  });
  $('[data-check-all]', root).addEventListener('change', (e) => $$('tbody input[type=checkbox]', root).forEach((i) => (i.checked = e.target.checked)));
  $('[data-search]', root).addEventListener('submit', (e) => { e.preventDefault(); go(qs('#/comments', { ...q, search: e.target.search.value.trim() })); });
}

// ================= menús =================
async function Menus() {
  const root = mount();
  const [menu, pages, posts, cats] = await Promise.all([
    api('GET', '/api/menu'), api('GET', '/api/posts?type=page&status=publish&per_page=100'),
    api('GET', '/api/posts?type=post&status=publish&per_page=30'), api('GET', '/api/terms?taxonomy=category'),
  ]);
  const names = { page: Object.fromEntries(pages.items.map((p) => [p.id, p.title])), post: Object.fromEntries(posts.items.map((p) => [p.id, p.title])), category: Object.fromEntries(cats.map((c) => [c.id, c.name])) };
  const autoItems = () => [{ type: 'custom', label: 'Inicio', url: '/', depth: 0 }, ...pages.items.filter((p) => !p.parent_id).map((p) => ({ type: 'page', object_id: p.id, label: '', depth: 0 }))];
  let auto = menu.auto;
  let items = auto ? autoItems() : menu.items;
  let dirty = false; let open = -1;
  const TYPE = { page: 'Página', post: 'Publicación', category: 'Categoría', custom: 'Enlace personalizado' };
  const original = (it) => (it.type === 'custom' ? '' : names[it.type]?.[it.object_id] ?? '(elemento borrado)');
  root.innerHTML = `<div class="page-head"><h1>Menús</h1></div>
    <p class="description">El menú principal aparece en la cabecera de tu sitio. Añade páginas, publicaciones, categorías o enlaces y ordénalos arrastrándolos.</p>
    <div class="menus-wrap">
      <div class="menu-sources">
        <h2>Añadir elementos del menú</h2>
        ${[['page', 'Páginas', pages.items.map((p) => [p.id, p.title])], ['post', 'Publicaciones', posts.items.map((p) => [p.id, p.title])], ['category', 'Categorías', cats.map((c) => [c.id, c.name])]].map(([t, label, list], i) => `
          <details class="accordion" ${i === 0 ? 'open' : ''}><summary>${label}</summary><div class="acc-body">
            <div class="checklist">${list.map(([id, n]) => `<label><input type="checkbox" data-src="${t}" value="${id}"> ${esc(n || '(sin título)')}</label>`).join('') || '<p class="muted">No hay elementos.</p>'}</div>
            <div class="acc-actions"><button class="button-link" data-select-all="${t}">Seleccionar todo</button><button class="button" data-add="${t}">Añadir al menú</button></div></div></details>`).join('')}
        <details class="accordion"><summary>Enlaces personalizados</summary><div class="acc-body form-stack">
          <label>URL<input data-custom-url placeholder="https://"></label><label>Texto del enlace<input data-custom-label></label>
          <div class="acc-actions"><span></span><button class="button" data-add-custom>Añadir al menú</button></div></div></details>
      </div>
      <div class="menu-edit">
        <div class="menu-edit-head"><b>Menú principal</b><button class="button button-primary" data-save-menu>Guardar menú</button></div>
        <div class="menu-edit-body">
          <div class="notice notice-info auto-note" ${auto ? '' : 'hidden'}><p>Ahora mismo el menú se genera <b>automáticamente</b> con tus páginas publicadas. Cualquier cambio que hagas aquí creará un menú personalizado.</p></div>
          <ul class="menu-items"></ul>
          <p class="muted empty-menu" hidden>Añade elementos desde la columna de la izquierda.</p>
        </div>
        <div class="menu-edit-foot"><button class="button-link delete" data-reset-menu ${auto ? 'hidden' : ''}>Volver al menú automático</button><button class="button button-primary" data-save-menu>Guardar menú</button></div>
      </div>
    </div>`;
  const ul = $('.menu-items', root);
  const touch = () => { dirty = true; if (auto) { auto = false; $('.auto-note', root).hidden = true; $('[data-reset-menu]', root).hidden = false; } };
  const draw = () => {
    ul.innerHTML = items.map((it, i) => `<li class="menu-item depth-${it.depth ? 1 : 0}${open === i ? ' open' : ''}" draggable="true" data-i="${i}">
      <div class="mi-bar"><span class="mi-handle">${icon('drag')}</span><span class="mi-title">${esc(it.label || original(it) || '(sin etiqueta)')}</span>${it.depth ? '<span class="mi-sub">subelemento</span>' : ''}<span class="mi-type">${TYPE[it.type]}</span><button class="icon-btn" data-toggle aria-label="Editar elemento">${icon(open === i ? 'up' : 'down')}</button></div>
      ${open === i ? `<div class="mi-body form-stack">
        ${it.type === 'custom' ? `<label>URL<input data-f="url" value="${esc(it.url)}"></label>` : ''}
        <label>Etiqueta de navegación<input data-f="label" value="${esc(it.label)}" placeholder="${esc(original(it))}"></label>
        ${it.type !== 'custom' ? `<p class="muted">Original: <b>${esc(original(it))}</b></p>` : ''}
        <div class="mi-move">Mover: <button class="button-link" data-move="-1" ${i === 0 ? 'disabled' : ''}>Subir</button><button class="button-link" data-move="1" ${i === items.length - 1 ? 'disabled' : ''}>Bajar</button>
          ${it.depth ? '<button class="button-link" data-depth="0">Sacar del submenú</button>' : i > 0 ? '<button class="button-link" data-depth="1">Convertir en subelemento</button>' : ''}</div>
        <p><button class="button-link delete" data-remove>Eliminar</button> | <button class="button-link" data-toggle>Cancelar</button></p></div>` : ''}</li>`).join('');
    $('.empty-menu', root).hidden = items.length > 0;
  };
  draw();
  root.addEventListener('click', async (e) => {
    const li = e.target.closest('.menu-item'); const i = li ? Number(li.dataset.i) : -1;
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.selectAll) { $$(`[data-src="${t.dataset.selectAll}"]`, root).forEach((c) => (c.checked = true)); }
    else if (t.dataset.add) {
      const chosen = $$(`[data-src="${t.dataset.add}"]:checked`, root);
      if (!chosen.length) return;
      touch(); chosen.forEach((c) => { items.push({ type: t.dataset.add, object_id: Number(c.value), label: '', depth: 0 }); c.checked = false; });
      draw();
    } else if (t.hasAttribute('data-add-custom')) {
      const url = $('[data-custom-url]', root).value.trim(); const label = $('[data-custom-label]', root).value.trim();
      if (!url || !label) return toast('Escribe la URL y el texto del enlace.', 'error');
      touch(); items.push({ type: 'custom', url, label, depth: 0 }); $('[data-custom-url]', root).value = ''; $('[data-custom-label]', root).value = ''; draw();
    } else if (t.hasAttribute('data-toggle')) { open = open === i ? -1 : i; draw(); }
    else if (t.dataset.move) { const j = i + Number(t.dataset.move); [items[i], items[j]] = [items[j], items[i]]; if (j === 0) items[0].depth = 0; open = j; touch(); draw(); }
    else if (t.dataset.depth) { items[i].depth = Number(t.dataset.depth); touch(); draw(); }
    else if (t.hasAttribute('data-remove')) { items.splice(i, 1); open = -1; touch(); draw(); }
    else if (t.hasAttribute('data-reset-menu')) {
      if (!confirm('¿Volver al menú automático? Se perderá el menú personalizado.')) return;
      await api('PUT', '/api/menu', { auto: true }); dirty = false; toast('Menú automático restaurado.'); reload();
    } else if (t.hasAttribute('data-save-menu')) {
      try { await api('PUT', '/api/menu', auto ? { auto: true } : { items }); dirty = false; toast('Menú guardado. <a href="/" target="_blank">Ver sitio</a>'); } catch (err) { errToast(err); }
    }
  });
  root.addEventListener('input', (e) => { const f = e.target.dataset.f; if (!f) return; const i = Number(e.target.closest('.menu-item').dataset.i); items[i][f] = e.target.value; touch(); $('.mi-title', e.target.closest('.menu-item')).textContent = items[i].label || original(items[i]); });
  // Arrastrar y soltar
  let dragI = -1;
  ul.addEventListener('dragstart', (e) => { const li = e.target.closest('.menu-item'); dragI = Number(li.dataset.i); li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  ul.addEventListener('dragend', () => { dragI = -1; draw(); });
  ul.addEventListener('dragover', (e) => {
    e.preventDefault();
    const li = e.target.closest('.menu-item'); if (!li || dragI < 0) return;
    const j = Number(li.dataset.i); if (j === dragI) return;
    const r = li.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
    const [it] = items.splice(dragI, 1);
    let to = j > dragI ? (after ? j : j - 1) : (after ? j + 1 : j);
    to = Math.max(0, Math.min(items.length, to));
    // Arrastrar hacia la derecha convierte en subelemento
    it.depth = to > 0 && e.clientX - ul.getBoundingClientRect().left > 60 ? 1 : 0;
    items.splice(to, 0, it); dragI = to; open = -1; touch(); draw();
    ul.children[to] && ul.children[to].classList.add('dragging');
  });
  return { isDirty: () => dirty };
}

// ================= personalizador =================
async function Customize() {
  document.body.classList.add('customizing');
  const root = mount('customizer');
  const [opts, pages] = await Promise.all([api('GET', '/api/options'), api('GET', '/api/posts?type=page&status=publish&per_page=100')]);
  const keys = ['blogname', 'blogdescription', 'show_logo', 'color_scheme', 'accent_color', 'header_layout', 'show_sidebar', 'footer_text', 'show_on_front', 'page_on_front', 'posts_per_page'];
  const draft = Object.fromEntries(keys.map((k) => [k, opts[k]]));
  const changed = () => keys.some((k) => String(draft[k]) !== String(opts[k]));
  const SWATCHES = ['#FCB606', '#FA6701', '#0066FF', '#501083', '#FCF0D4', '#FFFFFF'];
  root.innerHTML = `<aside class="cz-panel">
    <header class="cz-head"><a href="#/" class="icon-btn" aria-label="Cerrar el personalizador">${icon('close')}</a><button class="button button-primary" data-publish disabled>Publicado</button></header>
    <div class="cz-info"><small>Estás personalizando</small><b>${esc(opts.blogname)}</b></div>
    <div class="cz-sections">
      <details open><summary>Identidad del sitio</summary><div class="form-stack">
        <label>Título del sitio<input data-k="blogname" value="${esc(draft.blogname)}"></label>
        <label>Descripción corta<input data-k="blogdescription" value="${esc(draft.blogdescription)}"></label>
        <label class="check"><input type="checkbox" data-k="show_logo" ${draft.show_logo !== false ? 'checked' : ''}> Mostrar el logotipo de Teducas en la cabecera</label></div></details>
      <details open><summary>Modo claro y oscuro</summary><div class="form-stack">
        <fieldset><legend>Modo por defecto del sitio</legend>
          ${[['auto', 'Automático (según el dispositivo del visitante)'], ['dark', 'Oscuro'], ['light', 'Claro']].map(([v, l]) => `<label class="radio"><input type="radio" name="cs" data-k="color_scheme" value="${v}" ${(draft.color_scheme || 'auto') === v ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>
        <small>Los visitantes pueden cambiarlo con el botón ☀/☾ de la cabecera; su elección se recuerda en su navegador.</small></div></details>
      <details><summary>Colores</summary><div class="form-stack">
        <label>Color de acento<div class="color-row"><input type="color" data-k="accent_color" value="${esc(draft.accent_color)}"><code data-color-code>${esc(draft.accent_color)}</code></div></label>
        <div class="swatches">${SWATCHES.map((c) => `<button class="swatch" style="background:${c}" data-swatch="${c}" aria-label="Usar ${c}"></button>`).join('')}</div></div></details>
      <details><summary>Diseño</summary><div class="form-stack">
        <fieldset><legend>Cabecera</legend><label class="radio"><input type="radio" name="hl" data-k="header_layout" value="left" ${draft.header_layout !== 'center' ? 'checked' : ''}> Logo a la izquierda, menú a la derecha</label><label class="radio"><input type="radio" name="hl" data-k="header_layout" value="center" ${draft.header_layout === 'center' ? 'checked' : ''}> Cpublicación</label></fieldset>
        <label class="check"><input type="checkbox" data-k="show_sidebar" ${draft.show_sidebar ? 'checked' : ''}> Mostrar barra lateral con widgets</label></div></details>
      <details><summary>Ajustes de la página de inicio</summary><div class="form-stack">
        <label class="radio"><input type="radio" name="sof" data-k="show_on_front" value="posts" ${draft.show_on_front !== 'page' ? 'checked' : ''}> Tus últimas publicaciones</label>
        <label class="radio"><input type="radio" name="sof" data-k="show_on_front" value="page" ${draft.show_on_front === 'page' ? 'checked' : ''}> Una página estática</label>
        <label>Portada<select data-k="page_on_front"><option value="0">— Elegir —</option>${pages.items.map((p) => `<option value="${p.id}" ${Number(draft.page_on_front) === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select></label>
        <label>Publicaciones por página<input type="number" min="1" max="50" data-k="posts_per_page" value="${esc(draft.posts_per_page)}"></label></div></details>
      <details><summary>Pie de página</summary><div class="form-stack"><label>Texto del pie<input data-k="footer_text" value="${esc(draft.footer_text)}" placeholder="© ${new Date().getFullYear()} ${esc(opts.blogname)}"></label></div></details>
      <details><summary>Menús</summary><div class="form-stack"><p>Gestiona el menú principal desde la pantalla de menús.</p><a class="button" href="#/menus">Ir a Menús</a></div></details>
    </div>
    <footer class="cz-devices"><button class="icon-btn active" data-device="desktop" aria-label="Ordenador">${icon('desktop')}</button><button class="icon-btn" data-device="tablet" aria-label="Tableta">${icon('tablet')}</button><button class="icon-btn" data-device="mobile" aria-label="Móvil">${icon('mobile')}</button></footer>
  </aside>
  <div class="cz-preview"><iframe title="Vista previa del sitio" src="/"></iframe></div>`;
  const iframe = $('iframe', root); const pub = $('[data-publish]', root);
  const refresh = debounce(() => {
    let path = '/';
    try { path = iframe.contentWindow.location.pathname; } catch { /* */ }
    iframe.src = path + '?_cp=' + encodeURIComponent(JSON.stringify(draft));
  }, 350);
  iframe.addEventListener('load', () => {
    // Mantener la vista previa al navegar dentro del iframe
    try { const l = iframe.contentWindow.location; if (changed() && !l.search.includes('_cp=')) refresh(); } catch { /* */ }
  });
  const update = (k, v) => {
    draft[k] = v;
    pub.disabled = !changed(); pub.textContent = changed() ? 'Publicar' : 'Publicado';
    if (k === 'accent_color') $('[data-color-code]', root).textContent = v;
    refresh();
  };
  root.addEventListener('input', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value) : e.target.value;
    if (e.target.type === 'radio' && !e.target.checked) return;
    update(k, k === 'page_on_front' ? Number(v) : v);
  });
  root.addEventListener('click', async (e) => {
    const sw = e.target.closest('[data-swatch]');
    if (sw) { $('[data-k="accent_color"]', root).value = sw.dataset.swatch; update('accent_color', sw.dataset.swatch); }
    const dv = e.target.closest('[data-device]');
    if (dv) { $$('[data-device]', root).forEach((b) => b.classList.toggle('active', b === dv)); $('.cz-preview', root).dataset.device = dv.dataset.device; }
    if (e.target.closest('[data-publish]')) {
      try {
        const saved = await api('PUT', '/api/options', draft);
        Object.assign(opts, saved); ME.site.name = saved.blogname;
        pub.disabled = true; pub.textContent = 'Publicado';
        $('.ab-site span') && ($('.ab-site span').textContent = saved.blogname);
        toast('Cambios publicados.');
        refresh();
      } catch (err) { errToast(err); }
    }
  });
  return { isDirty: changed, cleanup: () => document.body.classList.remove('customizing') };
}

// ================= usuarios =================
async function Users(q) {
  const root = mount();
  const [users, roles] = await Promise.all([api('GET', '/api/users'), api('GET', '/api/roles')]);
  let list = q.role ? users.filter((u) => u.role === q.role) : users;
  if (q.search) { const s = q.search.toLowerCase(); list = list.filter((u) => [u.login, u.email, u.display_name].some((x) => String(x).toLowerCase().includes(s))); }
  const counts = {}; users.forEach((u) => (counts[u.role] = (counts[u.role] || 0) + 1));
  root.innerHTML = `<div class="page-head"><h1>Equipo</h1><a class="page-title-action" href="#/user-new">Invitar miembro</a></div>
  <div class="list-head"><ul class="subsubsub"><li><a href="#/users" class="${!q.role ? 'current' : ''}">Todos <span class="count">(${users.length})</span></a></li>
    ${roles.filter((r) => counts[r.key]).map((r) => `<li><a href="#/users?role=${r.key}" class="${q.role === r.key ? 'current' : ''}">${r.label} <span class="count">(${counts[r.key]})</span></a></li>`).join('')}</ul>
    <form class="search-box" data-search><input type="search" name="search" value="${esc(q.search || '')}"><button class="button">Buscar usuarios</button></form></div>
  <table class="list-table"><thead><tr><th class="column-primary">Nombre de usuario</th><th>Nombre</th><th>Correo electrónico</th><th>Perfil</th><th class="num">Publicaciones</th></tr></thead>
  <tbody>${list.map((u) => `<tr data-id="${u.id}"><td class="column-primary"><div class="user-cell"><span class="avatar">${initial(u.display_name || u.login)}</span><div><strong><a href="#/user/${u.id}">${esc(u.login)}</a></strong>${u.id === ME.id ? ' <span class="post-state">(tú)</span>' : ''}
      <div class="row-actions"><a href="${u.id === ME.id ? '#/profile' : '#/user/' + u.id}">Editar</a>${u.id === ME.id ? '' : ' | <a href="#" class="delete" data-del-user>Borrar</a>'} | <a href="/author/${esc(u.login)}" target="_blank">Ver</a></div></div></div></td>
    <td>${esc(u.display_name)}</td><td><a href="mailto:${esc(u.email)}">${esc(u.email)}</a></td><td>${esc(u.role_label)}</td><td class="num"><a href="#/posts?author=${u.id}">${u.post_count}</a></td></tr>`).join('') || '<tr class="no-items"><td colspan="5">No se han encontrado usuarios.</td></tr>'}</tbody></table>`;
  root.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-del-user]')) return;
    e.preventDefault();
    const u = users.find((x) => x.id === Number(e.target.closest('tr').dataset.id));
    const others = users.filter((x) => x.id !== u.id);
    const m = openModal('Borrar usuario', `<p>Vas a borrar al usuario <b>${esc(u.login)}</b>.</p>
      ${u.post_count ? `<p>¿Qué hacemos con el contenido de este usuario?</p><label>Atribuir todo el contenido a:<select data-reassign>${others.map((o) => `<option value="${o.id}" ${o.id === ME.id ? 'selected' : ''}>${esc(o.display_name || o.login)}</option>`).join('')}</select></label>` : '<p>Este usuario no tiene contenido.</p>'}`,
    { footer: '<button class="button" data-close-m>Cancelar</button><button class="button button-danger" data-confirm-del>Confirmar borrado</button>' });
    $('[data-close-m]', m.el).onclick = m.close;
    $('[data-confirm-del]', m.el).onclick = async () => {
      const r = $('[data-reassign]', m.el);
      try { await api('DELETE', `/api/users/${u.id}?reassign=${r ? r.value : ME.id}`); m.close(); toast('Usuario borrado.'); reload(); } catch (err) { errToast(err); }
    };
  });
  $('[data-search]', root).addEventListener('submit', (e) => { e.preventDefault(); go(qs('#/users', { ...q, search: e.target.search.value.trim() })); });
}

function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+';
  const a = new Uint32Array(20); crypto.getRandomValues(a);
  return [...a].map((n) => chars[n % chars.length]).join('');
}
function pwStrength(pw) {
  if (!pw) return ['', ''];
  let s = 0;
  if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s <= 1 ? ['Muy débil', 'bad'] : s === 2 ? ['Débil', 'bad'] : s === 3 ? ['Media', 'mid'] : ['Fuerte', 'good'];
}

async function UserForm(id) {
  const root = mount();
  const isNew = id === null; const isMe = id === 'me' || id === ME.id;
  let u = null;
  if (isMe) u = await api('GET', '/api/me');
  else if (!isNew) { const all = await api('GET', '/api/users'); u = all.find((x) => x.id === id); if (!u) throw new Error('Usuario no encontrado.'); }
  const roles = can('manage_users') ? await api('GET', '/api/roles') : [];
  root.innerHTML = `<div class="page-head"><h1>${isNew ? 'Invitar miembro' : isMe ? 'Perfil' : 'Editar usuario ' + esc(u.login)}</h1>${!isNew && !isMe ? '<a class="page-title-action" href="#/user-new">Invitar miembro</a>' : ''}</div>
  ${isNew ? '<p class="description">Crea un nuevo usuario y añádelo a este sitio.</p>' : ''}
  <form class="form-table" id="user-form" autocomplete="off">
    <h2>Nombre</h2>
    <div class="row"><label for="f-login">Nombre de usuario ${isNew ? '<span class="req">(obligatorio)</span>' : ''}</label><div><input id="f-login" name="login" value="${esc(u?.login || '')}" ${isNew ? 'required' : 'disabled'}>${isNew ? '' : '<p class="description">El nombre de usuario no se puede cambiar.</p>'}</div></div>
    ${!isNew && !isMe || (isMe && can('manage_users')) ? `<div class="row"><label for="f-role">Perfil</label><div><select id="f-role" name="role" ${isMe ? 'disabled' : ''}>${roles.map((r) => `<option value="${r.key}" ${(u?.role || 'subscriber') === r.key ? 'selected' : ''}>${r.label}</option>`).join('')}</select></div></div>` : ''}
    <div class="row"><label for="f-name">Nombre visible públicamente</label><div><input id="f-name" name="display_name" value="${esc(u?.display_name || '')}"></div></div>
    <h2>Información de contacto</h2>
    <div class="row"><label for="f-email">Correo electrónico ${isNew ? '' : '<span class="req">(obligatorio)</span>'}</label><div><input id="f-email" type="email" name="email" value="${esc(u?.email || '')}"></div></div>
    ${!isNew ? `<h2>Acerca de${isMe ? ' ti' : 'l usuario'}</h2><div class="row"><label for="f-bio">Información biográfica</label><div><textarea id="f-bio" name="bio" rows="5">${esc(u?.bio || '')}</textarea><p class="description">Comparte un poco de información biográfica para el perfil. Puede mostrarse públicamente en tus publicaciones.</p></div></div>` : ''}
    ${isNew ? `<div class="row"><label for="f-role">Perfil</label><div><select id="f-role" name="role">${roles.map((r) => `<option value="${r.key}" ${r.key === 'subscriber' ? 'selected' : ''}>${r.label}</option>`).join('')}</select></div></div>` : ''}
    <h2>Gestión de la cuenta</h2>
    <div class="row"><label for="f-pass">${isNew ? 'Contraseña <span class="req">(obligatorio)</span>' : 'Nueva contraseña'}</label><div>
      <div class="pw-wrap ${isNew ? '' : 'collapsed'}">
        ${isNew ? '' : '<button type="button" class="button" data-set-pw>Establecer nueva contraseña</button>'}
        <div class="pw-fields"><div class="pw-row"><input id="f-pass" name="password" type="text" autocomplete="new-password" value="${isNew ? genPassword() : ''}"><button type="button" class="button" data-toggle-pw>Ocultar</button><button type="button" class="button" data-gen>Generar</button></div><span class="pw-meter"></span></div>
      </div></div></div>
    <p class="submit"><button class="button button-primary">${isNew ? 'Invitar miembro' : isMe ? 'Actualizar perfil' : 'Actualizar usuario'}</button></p>
  </form>`;
  const form = $('#user-form', root); const pw = $('#f-pass', root); const meter = $('.pw-meter', root);
  const showStrength = () => { const [l, c] = pwStrength(pw.value); meter.textContent = l; meter.className = 'pw-meter ' + c; };
  showStrength();
  pw.addEventListener('input', showStrength);
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-set-pw]')) { $('.pw-wrap', root).classList.remove('collapsed'); e.target.remove(); pw.value = genPassword(); showStrength(); pw.focus(); }
    if (e.target.closest('[data-gen]')) { pw.value = genPassword(); pw.type = 'text'; showStrength(); }
    if (e.target.closest('[data-toggle-pw]')) { const t = e.target.closest('[data-toggle-pw]'); pw.type = pw.type === 'text' ? 'password' : 'text'; t.textContent = pw.type === 'text' ? 'Ocultar' : 'Mostrar'; }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.password) delete body.password;
    try {
      if (isNew) { const r = await api('POST', '/api/users', body); toast(`Usuario <b>${esc(r.login)}</b> creado.`); go('#/users'); }
      else if (isMe) { const r = await api('PUT', '/api/me', body); ME.display_name = r.display_name; toast('Perfil actualizado.'); reload(); }
      else { await api('PUT', '/api/users/' + id, body); toast('Usuario actualizado.'); reload(); }
    } catch (err) { errToast(err); }
  });
}

// ================= ajustes =================
async function Settings(section) {
  const root = mount();
  const [o, pages] = await Promise.all([api('GET', '/api/options'), section === 'reading' ? api('GET', '/api/posts?type=page&status=publish&per_page=100') : { items: [] }]);
  const pageOpts = (sel) => `<option value="0">— Elegir —</option>` + pages.items.map((p) => `<option value="${p.id}" ${Number(sel) === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('');
  const T = { general: 'Configuración general', reading: 'Ajustes de lectura', discussion: 'Ajustes de comentarios' };
  const body = {
    general: `<div class="row"><label for="s1">Título del sitio</label><div><input id="s1" name="blogname" value="${esc(o.blogname)}"></div></div>
      <div class="row"><label for="s2">Descripción corta</label><div><input id="s2" name="blogdescription" value="${esc(o.blogdescription)}"><p class="description">En pocas palabras, explica de qué va este sitio.</p></div></div>
      <div class="row"><label>Dirección del sitio (URL)</label><div><code>${esc(location.origin)}</code></div></div>`,
    reading: `<div class="row"><span class="lbl">Tu página de inicio muestra</span><div><fieldset>
        <label class="radio"><input type="radio" name="show_on_front" value="posts" ${o.show_on_front !== 'page' ? 'checked' : ''}> Tus últimas publicaciones</label>
        <label class="radio"><input type="radio" name="show_on_front" value="page" ${o.show_on_front === 'page' ? 'checked' : ''}> Una <a href="#/pages">página estática</a> (elige abajo)</label>
        <div class="indent"><label>Página de inicio: <select name="page_on_front">${pageOpts(o.page_on_front)}</select></label>
        <label>Página de publicaciones: <select name="page_for_posts">${pageOpts(o.page_for_posts)}</select></label></div></fieldset></div></div>
      <div class="row"><label for="s3">Número máximo de publicaciones a mostrar en el sitio</label><div><input id="s3" class="small" type="number" min="1" max="100" name="posts_per_page" value="${esc(o.posts_per_page)}"> publicaciones</div></div>`,
    discussion: `<div class="row"><span class="lbl">Ajustes por defecto de las publicaciones</span><div><label class="check"><input type="checkbox" name="default_comment_status" ${o.default_comment_status === 'open' ? 'checked' : ''}> Permitir que se publiquen comentarios en las nuevas publicaciones</label><p class="description">Puedes cambiarlo individualmente en cada publicación.</p></div></div>
      <div class="row"><span class="lbl">Otros ajustes de comentarios</span><div><label class="check"><input type="checkbox" name="require_name_email" ${o.require_name_email ? 'checked' : ''}> El autor del comentario debe rellenar el nombre y el correo electrónico</label></div></div>
      <div class="row"><span class="lbl">Para que un comentario aparezca</span><div><label class="check"><input type="checkbox" name="comment_moderation" ${o.comment_moderation ? 'checked' : ''}> El comentario debe aprobarse manualmente siempre</label>
        <p class="description">Si está desactivado, el autor del comentario debe tener un comentario previamente aprobado (los nuevos comentaristas siempre pasan por moderación).</p></div></div>`,
  };
  root.innerHTML = `<div class="page-head"><h1>${T[section]}</h1></div><form class="form-table" id="settings-form">${body[section]}<p class="submit"><button class="button button-primary">Guardar cambios</button></p></form>`;
  $('#settings-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const data = {};
    for (const el of f.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') data[el.name] = el.name === 'default_comment_status' ? (el.checked ? 'open' : 'closed') : el.checked;
      else if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; }
      else data[el.name] = el.type === 'number' || el.tagName === 'SELECT' ? Number(el.value) : el.value;
    }
    if (data.show_on_front === 'page' && !data.page_on_front) return toast('Elige qué página usar como portada.', 'error');
    if (data.page_on_front && data.page_on_front === data.page_for_posts) return toast('La página de inicio y la de publicaciones no pueden ser la misma.', 'error');
    try {
      const r = await api('PUT', '/api/options', data);
      if (section === 'general') { ME.site.name = r.blogname; $('.ab-site span').textContent = r.blogname; }
      toast('Ajustes guardados.');
    } catch (err) { errToast(err); }
  });
}

// ================= arranque =================
async function boot() {
  try { ME = await api('GET', '/api/me'); } catch { return; }
  renderShell();
  window.addEventListener('hashchange', router);
  window.addEventListener('beforeunload', (e) => { if (current.isDirty && current.isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  router();
}
window.addEventListener('DOMContentLoaded', boot);
