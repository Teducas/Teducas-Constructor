'use strict';
// Teducas Studio — gestor de contenidos y cursos. Sin dependencias: solo Node.js (>= 22.5).
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const D = require('./lib/db');
const U = require('./lib/util');
const T = require('./lib/theme');
const S = require('./lib/security');
const C = require('./lib/courses');
const H = require('./lib/hub');
const DEV = require('./lib/devlogin');
const TB = require('./public/builder-render');

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(__dirname, 'public');
// TLS: TLS_CERT + TLS_KEY (PEM) o TLS_PFX (+ TLS_PASSPHRASE)
const TLS = process.env.TLS_CERT && process.env.TLS_KEY ? { cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) }
  : process.env.TLS_PFX ? { pfx: fs.readFileSync(process.env.TLS_PFX), passphrase: process.env.TLS_PASSPHRASE || '' } : null;
const COOKIE = TLS || process.env.COOKIE_SECURE ? '__Host-teducas_session' : 'teducas_session';
const isSecure = (req) => !!req.socket.encrypted || (!!process.env.TRUST_PROXY && String(req.headers['x-forwarded-proto'] || '').startsWith('https'));
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const UPLOAD_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif', 'application/pdf': '.pdf', 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'text/plain': '.txt' };

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

// ---------- utilidades HTTP ----------
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'El archivo es demasiado grande.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readForm(req, limit) { return Object.fromEntries(new URLSearchParams((await readBody(req, limit)).toString('utf8'))); }
async function readJson(req) {
  const raw = (await readBody(req, 5e6)).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { fail(400, 'JSON no válido'); }
}
// Respuestas con cabeceras de seguridad y compresión gzip/brotli para texto
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|rss\+xml|xml))|image\/svg/;
function encodingFor(req) {
  const ae = String(req?.headers['accept-encoding'] || '');
  return /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null;
}
function send(res, status, body, type = 'text/html; charset=utf-8', headers = {}) {
  const req = res.req;
  const h = { 'Content-Type': type, ...S.securityHeaders(req && isSecure(req)), ...headers };
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''));
  const enc = buf.length > 1024 && COMPRESSIBLE.test(type) ? encodingFor(req) : null;
  if (enc) { buf = enc === 'br' ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }) : zlib.gzipSync(buf, { level: 6 }); h['Content-Encoding'] = enc; h.Vary = 'Accept-Encoding'; }
  h['Content-Length'] = buf.length;
  res.writeHead(status, h);
  res.end(req && req.method === 'HEAD' ? undefined : buf);
}
const json = (res, data, status = 200, headers = {}) => send(res, status, JSON.stringify(data), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store', ...headers });
const redirect = (res, to, headers = {}) => { res.writeHead(302, { Location: to, ...S.securityHeaders(res.req && isSecure(res.req)), ...headers }); res.end(); };

// Archivos estáticos: ETag, caché y compresión en memoria de los recursos de texto
const staticCache = new Map();
function serveStatic(res, base, rel) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) return false;
  let stat; try { stat = fs.statSync(file); } catch { return false; }
  if (!stat.isFile()) return false;
  const req = res.req;
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = { 'Content-Type': type, ETag: etag, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': base === D.UPLOAD_DIR ? 'public, max-age=604800' : 'public, max-age=300, must-revalidate' };
  if (ext === '.svg') headers['Content-Security-Policy'] = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true; }
  const enc = COMPRESSIBLE.test(type) && stat.size > 1024 ? encodingFor(req) : null;
  if (enc && stat.size < 5e6) {
    const key = `${file}|${etag}|${enc}`;
    let buf = staticCache.get(key);
    if (!buf) { const rawBuf = fs.readFileSync(file); buf = enc === 'br' ? zlib.brotliCompressSync(rawBuf) : zlib.gzipSync(rawBuf, { level: 9 }); staticCache.set(key, buf); }
    res.writeHead(200, { ...headers, 'Content-Encoding': enc, Vary: 'Accept-Encoding', 'Content-Length': buf.length });
    res.end(req.method === 'HEAD' ? undefined : buf);
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
  if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
  return true;
}

// ---------- sesiones (cookie) y tokens (Bearer JWT) ----------
// En la base de datos solo se guarda el hash SHA-256 del token de sesión.
function currentUser(req) {
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ')) {
    const claims = S.verifyJwt(auth.slice(7).trim());
    req.authBearer = true;
    return claims && claims.typ === 'access' ? U.userById(Number(claims.sub)) || null : null;
  }
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const s = D.get('SELECT user_id, expires FROM sessions WHERE token = ?', S.hashToken(token));
  if (!s || s.expires < Date.now()) return null;
  return U.userById(s.user_id) || null;
}
function startSession(req, userId, remember) {
  const token = S.randomToken(32);
  const ttl = remember ? 14 * 864e5 : 2 * 864e5;
  D.run('INSERT INTO sessions(token, user_id, expires) VALUES(?,?,?)', S.hashToken(token), userId, Date.now() + ttl);
  D.run('DELETE FROM sessions WHERE expires < ?', Date.now());
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${isSecure(req) || COOKIE.startsWith('__Host-') ? '; Secure' : ''}${remember ? `; Max-Age=${ttl / 1000}` : ''}`;
}
const endSession = (req) => D.run('DELETE FROM sessions WHERE token = ?', S.hashToken(parseCookies(req)[COOKIE] || ''));
const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${COOKIE.startsWith('__Host-') ? '; Secure' : ''}`;

// Emisión de tokens: acceso (JWT, 15 min) + refresco (opaco, 30 días, rotación con detección de reutilización)
const REFRESH_TTL = 30 * 864e5;
function issueTokens(userId, family = S.randomToken(12)) {
  const refresh = S.randomToken(48);
  D.run('INSERT INTO refresh_tokens(user_id, token_hash, family, expires, created) VALUES(?,?,?,?,?)', userId, S.hashToken(refresh), family, Date.now() + REFRESH_TTL, D.now());
  return { token_type: 'Bearer', access_token: S.signJwt({ sub: String(userId), typ: 'access' }), expires_in: S.ACCESS_TTL, refresh_token: refresh, refresh_expires_in: REFRESH_TTL / 1000 };
}
async function handleAuth(req, res, url) {
  const ip = req.socket.remoteAddress || '';
  const b = await readJson(req);
  if (url.pathname === '/api/auth/token') {
    const login = String(b.username || b.login || '').trim();
    const rl = S.rateLimit(`login:${ip}:${login.toLowerCase()}`);
    if (rl.blocked) return json(res, { error: 'Demasiados intentos. Espera unos minutos.' }, 429, { 'Retry-After': String(rl.retryAfter) });
    const u = D.get("SELECT * FROM users WHERE lower(login) = lower(?) OR (email != '' AND lower(email) = lower(?))", login, login);
    if (!u || !D.verifyPassword(String(b.password || ''), u.pass_hash)) { rl.hit(); return json(res, { error: 'Credenciales no válidas.' }, 401); }
    rl.clear();
    return json(res, issueTokens(u.id));
  }
  if (url.pathname === '/api/auth/refresh') {
    const row = D.get('SELECT * FROM refresh_tokens WHERE token_hash = ?', S.hashToken(String(b.refresh_token || '')));
    if (!row || row.expires < Date.now()) return json(res, { error: 'Token de refresco no válido o caducado.' }, 401);
    if (row.revoked) {
      // Reutilización de un token ya rotado: posible robo → se revoca toda la familia
      D.run('UPDATE refresh_tokens SET revoked = 1 WHERE family = ?', row.family);
      return json(res, { error: 'Token reutilizado. Por seguridad se han cerrado todas las sesiones de este dispositivo.' }, 401);
    }
    D.run('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?', row.id);
    if (!U.userById(row.user_id)) return json(res, { error: 'Usuario no encontrado.' }, 401);
    return json(res, issueTokens(row.user_id, row.family));
  }
  if (url.pathname === '/api/auth/revoke') {
    const row = D.get('SELECT * FROM refresh_tokens WHERE token_hash = ?', S.hashToken(String(b.refresh_token || '')));
    if (row) D.run('UPDATE refresh_tokens SET revoked = 1 WHERE family = ?', row.family);
    return json(res, { ok: true });
  }
  return json(res, { error: 'Ruta no encontrada.' }, 404);
}

// ---------- páginas de acceso / instalación ----------
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,500;0,600;0,700;1,500&family=Poppins:wght@400;500;600;700&display=swap">';
function authPage(title, inner) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${U.esc(title)} · Teducas</title><script>(function(){try{var p=localStorage.getItem('teducas:admin-theme')||'auto';document.documentElement.dataset.theme=p==='auto'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):p;}catch(e){}})();</script>${FONTS}<link rel="stylesheet" href="/assets/admin.css"></head>
  <body class="auth-body"><main class="auth-split">
    <section class="auth-brand" aria-hidden="true">
      <img src="/assets/teducas-logo.webp" alt="" class="auth-brand-logo">
      <p class="auth-brand-quote">Crea, enseña y publica.<br><span>Tu espacio para compartir conocimiento.</span></p>
      <div class="auth-brand-dots"><i></i><i></i><i></i></div>
    </section>
    <section class="auth-panel"><div class="auth-box"><a class="auth-logo" href="/"><img src="/assets/teducas-logo.webp" alt="Teducas — ir al sitio"></a>${inner}</div></section>
  </main></body></html>`;
}
function loginPage(error = '', redirectTo = '/admin', info = '', req = null, user = null) {
  const dev = req && DEV.allowed(req, { tls: !!TLS }) ? DEV.panel(user) : '';
  return authPage('Acceder', `<h1 class="auth-h">Hola de nuevo</h1><p class="auth-sub">Accede a tu estudio para seguir creando.</p>
  ${error ? `<div class="auth-error">${U.esc(error)}</div>` : ''}${info ? `<div class="auth-info">${U.esc(info)}</div>` : ''}
  <form method="post" action="/login" class="auth-form">
    <label>Usuario o correo electrónico<input name="log" autocomplete="username" required autofocus></label>
    <label>Contraseña<input name="pwd" type="password" autocomplete="current-password" required></label>
    <label class="check"><input type="checkbox" name="remember" value="1"> Mantener la sesión iniciada</label>
    <button class="button button-primary button-large" type="submit">Entrar</button>
    <input type="hidden" name="redirect_to" value="${U.esc(redirectTo)}">
  </form><p class="auth-sub">¿No tienes cuenta? <a href="/registro${redirectTo && redirectTo !== '/admin' ? `?redirect=${encodeURIComponent(redirectTo)}` : ''}">Crear cuenta</a></p>${dev}<p class="auth-back"><a href="/">← Volver a ${U.esc(D.getOption('blogname'))}</a></p>`);
}
function installPage(error = '') {
  return authPage('Primeros pasos', `<h1 class="auth-h">Empecemos</h1><p class="auth-sub">Dos minutos y tu sitio estará listo para publicar.</p>
  ${error ? `<div class="auth-error">${U.esc(error)}</div>` : ''}
  <form method="post" action="/install" class="auth-form">
    <label>Nombre del sitio<input name="blogname" required value="Teducas"></label>
    <label>Usuario<input name="login" required pattern="[A-Za-z0-9_.@-]{3,60}" title="3-60 caracteres: letras, números, _ . @ -"></label>
    <label>Contraseña<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
    <label>Correo electrónico<input name="email" type="email" required></label>
    <button class="button button-primary button-large" type="submit">Crear mi sitio</button>
  </form>`);
}

// ---------- serialización de publicaciones para la API ----------
function postOut(p, full = false) {
  const author = U.userById(p.author_id);
  const out = {
    id: p.id, type: p.type, title: p.title, slug: p.slug, status: p.status, author_id: p.author_id,
    author_name: author ? author.display_name || author.login : '—', parent_id: p.parent_id, menu_order: p.menu_order,
    featured_media: p.featured_media, featured_url: U.mediaUrl(p.featured_media), comment_status: p.comment_status, sticky: !!p.sticky,
    created: p.created, modified: p.modified, published_at: p.published_at, link: U.permalink(p),
    categories: U.postTerms(p.id, 'category').map((t) => ({ id: t.id, name: t.name })),
    tags: U.postTerms(p.id, 'post_tag').map((t) => ({ id: t.id, name: t.name })),
    comment_count: D.get('SELECT COUNT(*) n FROM comments WHERE post_id = ? AND status != \'trash\'', p.id).n,
  };
  out.has_builder = !!p.builder;
  if (full) { out.content = p.content; out.excerpt = p.excerpt; out.builder = p.builder ? JSON.parse(p.builder) : null; }
  return out;
}
const userOut = (u) => ({ ...u, role_label: U.ROLES[u.role]?.label || u.role, post_count: D.get("SELECT COUNT(*) n FROM posts WHERE author_id = ? AND type='post' AND status != 'trash'", u.id).n });

function savePost(user, body, existing) {
  const type = existing ? existing.type : body.type === 'page' ? 'page' : 'post';
  if (type === 'page' ? !U.can(user, 'edit_pages') : !U.can(user, 'edit_posts')) fail(403, 'No tienes permiso para esto.');
  if (existing && !U.canEditPost(user, existing)) fail(403, 'No puedes editar este contenido.');
  const t = D.now();
  const title = String(body.title ?? existing?.title ?? '').slice(0, 300);
  let content = String(body.content ?? existing?.content ?? '');
  // Diseño del constructor visual: se guarda en JSON y el HTML se genera en el servidor
  let builder = existing?.builder ?? null;
  if (body.builder !== undefined) {
    if (!body.builder) builder = null;
    else {
      let parsed;
      try { parsed = typeof body.builder === 'string' ? JSON.parse(body.builder) : body.builder; } catch { fail(400, 'El diseño no es válido.'); }
      if (!parsed || !Array.isArray(parsed.sections)) fail(400, 'El diseño no es válido.');
      builder = JSON.stringify(parsed);
      if (builder.length > 3e6) fail(413, 'El diseño es demasiado grande.');
      content = TB.renderLayout(parsed);
    }
  }
  if (!U.can(user, 'unfiltered_html')) content = U.sanitizeHtml(content);
  let status = ['publish', 'draft', 'pending', 'private', 'trash', 'future'].includes(body.status) ? body.status : existing?.status || 'draft';
  if ((status === 'publish' || status === 'future' || status === 'private') && !U.can(user, 'publish')) status = 'pending';
  // Fecha de publicación: null = "inmediatamente" al publicar; una fecha futura programa la publicación
  let published = existing?.published_at ? new Date(existing.published_at) : null;
  if (body.published_at !== undefined) published = body.published_at ? new Date(body.published_at) : null;
  if (published && isNaN(published)) published = null;
  if (status === 'publish' || status === 'future') {
    if (!published) published = new Date();
    status = published > new Date() ? 'future' : 'publish';
  } else if (status === 'private' && !published) published = new Date();
  const exId = existing?.id || 0;
  let slug;
  if (body.slug) slug = body.slug === existing?.slug ? existing.slug : D.uniquePostSlug(body.slug, exId);
  else if (existing && existing.slug && existing.title) slug = existing.slug;
  else slug = D.uniquePostSlug(title, exId);
  const v = {
    title, content, slug, status,
    excerpt: String(body.excerpt ?? existing?.excerpt ?? '').slice(0, 1000),
    parent_id: Number(body.parent_id ?? existing?.parent_id ?? 0) || 0,
    menu_order: Number(body.menu_order ?? existing?.menu_order ?? 0) || 0,
    featured_media: Number(body.featured_media ?? existing?.featured_media ?? 0) || 0,
    comment_status: (body.comment_status ?? existing?.comment_status ?? (type === 'post' ? D.getOption('default_comment_status') : 'closed')) === 'open' ? 'open' : 'closed',
    sticky: body.sticky !== undefined ? (body.sticky ? 1 : 0) : existing?.sticky || 0,
    published_at: published ? published.toISOString() : null,
  };
  let id;
  if (existing) {
    id = existing.id;
    D.run(`UPDATE posts SET title=?, content=?, slug=?, status=?, excerpt=?, parent_id=?, menu_order=?, featured_media=?, comment_status=?, sticky=?, published_at=?, builder=?, modified=? WHERE id=?`,
      v.title, v.content, v.slug, v.status, v.excerpt, v.parent_id, v.menu_order, v.featured_media, v.comment_status, v.sticky, v.published_at, builder, t, id);
  } else {
    id = Number(D.run(`INSERT INTO posts(type, title, content, slug, status, excerpt, parent_id, menu_order, featured_media, comment_status, sticky, published_at, builder, author_id, created, modified)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, type, v.title, v.content, v.slug, v.status, v.excerpt, v.parent_id, v.menu_order, v.featured_media, v.comment_status, v.sticky, v.published_at, builder, user.id, t, t).lastInsertRowid);
  }
  if (body.author_id && U.can(user, 'edit_others') && U.userById(Number(body.author_id))) D.run('UPDATE posts SET author_id = ? WHERE id = ?', Number(body.author_id), id);
  if (type === 'post') {
    const setTerms = (tax, ids) => {
      D.run('DELETE FROM term_relationships WHERE post_id = ? AND term_id IN (SELECT id FROM terms WHERE taxonomy = ?)', id, tax);
      for (const tid of ids) D.run('INSERT OR IGNORE INTO term_relationships(post_id, term_id) VALUES(?, ?)', id, tid);
    };
    if (Array.isArray(body.categories)) {
      let ids = body.categories.map(Number).filter((x) => D.get("SELECT id FROM terms WHERE id = ? AND taxonomy='category'", x));
      if (!ids.length) { const def = D.get("SELECT id FROM terms WHERE taxonomy='category' ORDER BY id LIMIT 1"); if (def) ids = [def.id]; }
      setTerms('category', ids);
    } else if (!existing) {
      const def = D.get("SELECT id FROM terms WHERE taxonomy='category' ORDER BY id LIMIT 1");
      if (def) setTerms('category', [def.id]);
    }
    if (Array.isArray(body.tags)) {
      const ids = [];
      for (const name of body.tags.map((s) => String(s).trim()).filter(Boolean).slice(0, 40)) {
        let term = D.get("SELECT id FROM terms WHERE taxonomy='post_tag' AND lower(name) = lower(?)", name);
        if (!term) term = { id: Number(D.run("INSERT INTO terms(taxonomy, name, slug) VALUES('post_tag', ?, ?)", name.slice(0, 100), D.uniqueTermSlug('post_tag', name)).lastInsertRowid) };
        ids.push(term.id);
      }
      setTerms('post_tag', ids);
    }
  }
  return D.get('SELECT * FROM posts WHERE id = ?', id);
}

// ---------- API REST ----------
const api = [];
const route = (method, pattern, cap, fn) => api.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), cap, fn });
const need = (user, cap) => { if (!U.can(user, cap)) fail(403, 'No tienes permisos suficientes.'); };

route('GET', '/api/me', null, ({ user }) => ({ ...userOut(user), caps: U.ROLES[user.role].caps,
  pending: U.can(user, 'moderate_comments') ? D.get("SELECT COUNT(*) n FROM comments WHERE status='pending'").n : 0,
  site: { name: D.getOption('blogname'), url: '/', default_comment_status: D.getOption('default_comment_status') } }));
route('PUT', '/api/me', null, async ({ user, req }) => {
  const b = await readJson(req);
  D.run('UPDATE users SET display_name=?, email=?, bio=? WHERE id=?', String(b.display_name ?? user.display_name).slice(0, 100), String(b.email ?? user.email).slice(0, 100), String(b.bio ?? user.bio).slice(0, 2000), user.id);
  if (b.password) {
    if (String(b.password).length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres.');
    D.run('UPDATE users SET pass_hash=? WHERE id=?', D.hashPassword(String(b.password)), user.id);
  }
  return userOut(U.userById(user.id));
});

route('GET', '/api/dashboard', null, ({ user }) => {
  const c = (sql, ...p) => D.get(sql, ...p).n;
  return {
    posts: c("SELECT COUNT(*) n FROM posts WHERE type='post' AND status IN ('publish','future')"),
    pages: c("SELECT COUNT(*) n FROM posts WHERE type='page' AND status='publish'"),
    comments: c("SELECT COUNT(*) n FROM comments WHERE status='approved'"),
    pending: c("SELECT COUNT(*) n FROM comments WHERE status='pending'"),
    media: c('SELECT COUNT(*) n FROM media'),
    scheduled: D.all("SELECT id, title, published_at FROM posts WHERE status='future' ORDER BY published_at LIMIT 5"),
    recent: D.all("SELECT id, type, title, slug, published_at FROM posts WHERE type='post' AND status='publish' ORDER BY published_at DESC LIMIT 5"),
    drafts: D.all("SELECT id, type, title, modified, content FROM posts WHERE status='draft' AND author_id=? ORDER BY modified DESC LIMIT 4", user.id)
      .map((d) => ({ ...d, content: U.stripTags(d.content).slice(0, 120) })),
    recent_comments: D.all("SELECT c.id, c.author_name, c.content, c.status, c.created, p.title, p.slug FROM comments c JOIN posts p ON p.id=c.post_id WHERE c.status IN ('approved','pending') ORDER BY c.created DESC LIMIT 5"),
  };
});

route('GET', '/api/posts', 'edit_posts', ({ user, q }) => {
  const type = q.type === 'page' ? 'page' : 'post';
  if (type === 'page') need(user, 'edit_pages');
  const where = ['p.type = ?']; const params = [type];
  if (q.status && q.status !== 'all') { where.push('p.status = ?'); params.push(q.status); } else where.push("p.status != 'trash'");
  if (q.search) { where.push('(p.title LIKE ? OR p.content LIKE ?)'); params.push(`%${q.search}%`, `%${q.search}%`); }
  if (q.category) { where.push('p.id IN (SELECT post_id FROM term_relationships WHERE term_id = ?)'); params.push(Number(q.category)); }
  if (q.author) { where.push('p.author_id = ?'); params.push(Number(q.author)); }
  if (q.month) { where.push('substr(coalesce(p.published_at, p.created),1,7) = ?'); params.push(q.month); }
  const per = Math.min(100, Number(q.per_page) || 20);
  const page = Math.max(1, Number(q.page) || 1);
  const w = where.join(' AND ');
  const total = D.get(`SELECT COUNT(*) n FROM posts p WHERE ${w}`, ...params).n;
  const orderBy = { title: 'p.title COLLATE NOCASE', date: 'coalesce(p.published_at, p.modified)', modified: 'p.modified' }[q.orderby] || (type === 'page' ? 'p.menu_order, p.title COLLATE NOCASE' : 'coalesce(p.published_at, p.modified)');
  const dir = q.order === 'asc' ? 'ASC' : q.order === 'desc' ? 'DESC' : (type === 'page' && !q.orderby ? 'ASC' : 'DESC');
  const items = D.all(`SELECT p.* FROM posts p WHERE ${w} ORDER BY ${orderBy} ${dir} LIMIT ? OFFSET ?`, ...params, per, (page - 1) * per).map((p) => postOut(p));
  const counts = {};
  for (const r of D.all('SELECT status, COUNT(*) n FROM posts WHERE type = ? GROUP BY status', type)) counts[r.status] = r.n;
  counts.all = Object.entries(counts).filter(([k]) => k !== 'trash').reduce((a, [, n]) => a + n, 0);
  counts.mine = D.get("SELECT COUNT(*) n FROM posts WHERE type=? AND author_id=? AND status!='trash'", type, user.id).n;
  const months = D.all("SELECT DISTINCT substr(coalesce(published_at, created),1,7) m FROM posts WHERE type=? AND status!='trash' ORDER BY m DESC", type).map((r) => r.m);
  return { items, total, pages: Math.max(1, Math.ceil(total / per)), counts, months };
});
route('GET', '/api/posts/:id', 'edit_posts', ({ user, params }) => {
  const p = D.get('SELECT * FROM posts WHERE id = ?', Number(params.id));
  if (!p) fail(404, 'No existe.');
  if (!U.canEditPost(user, p)) fail(403, 'No puedes editar este contenido.');
  return postOut(p, true);
});
route('POST', '/api/posts', 'edit_posts', async ({ user, req }) => postOut(savePost(user, await readJson(req), null), true));
route('PUT', '/api/posts/:id', 'edit_posts', async ({ user, req, params }) => {
  const p = D.get('SELECT * FROM posts WHERE id = ?', Number(params.id));
  if (!p) fail(404, 'No existe.');
  return postOut(savePost(user, await readJson(req), p), true);
});
function deletePost(user, id, force) {
  const p = D.get('SELECT * FROM posts WHERE id = ?', id);
  if (!p) return;
  if (!U.canEditPost(user, p)) fail(403, 'No puedes borrar este contenido.');
  if (force || p.status === 'trash') D.run('DELETE FROM posts WHERE id = ?', id);
  else D.run("UPDATE posts SET status='trash', modified=? WHERE id=?", D.now(), id);
}
route('DELETE', '/api/posts/:id', 'edit_posts', ({ user, params, q }) => { deletePost(user, Number(params.id), q.force === '1'); return { ok: true }; });
route('POST', '/api/posts/bulk', 'edit_posts', async ({ user, req }) => {
  const { ids = [], action } = await readJson(req);
  for (const id of ids.map(Number)) {
    const p = D.get('SELECT * FROM posts WHERE id = ?', id);
    if (!p || !U.canEditPost(user, p)) continue;
    if (action === 'trash') deletePost(user, id, false);
    else if (action === 'delete') deletePost(user, id, true);
    else if (action === 'restore') D.run("UPDATE posts SET status='draft', modified=? WHERE id=?", D.now(), id);
    else if (action === 'publish' || action === 'draft') savePost(user, { status: action }, p);
  }
  return { ok: true };
});

// Taxonomías
route('GET', '/api/terms', null, ({ q }) => {
  const tax = q.taxonomy === 'post_tag' ? 'post_tag' : 'category';
  return D.all(`SELECT t.*, (SELECT COUNT(*) FROM term_relationships r JOIN posts p ON p.id=r.post_id AND p.status!='trash' WHERE r.term_id=t.id) count
    FROM terms t WHERE taxonomy = ? ${q.search ? 'AND name LIKE ?' : ''} ORDER BY name COLLATE NOCASE`, tax, ...(q.search ? [`%${q.search}%`] : []));
});
route('POST', '/api/terms', null, async ({ user, req }) => {
  const b = await readJson(req);
  const tax = b.taxonomy === 'post_tag' ? 'post_tag' : 'category';
  if (!U.can(user, 'manage_terms') && !(tax === 'category' && U.can(user, 'publish'))) fail(403, 'No tienes permisos suficientes.');
  const name = String(b.name || '').trim().slice(0, 100);
  if (!name) fail(400, 'El nombre es obligatorio.');
  if (D.get('SELECT id FROM terms WHERE taxonomy=? AND lower(name)=lower(?) AND parent_id=?', tax, name, Number(b.parent_id) || 0)) fail(409, 'Ya existe un término con ese nombre.');
  const id = Number(D.run('INSERT INTO terms(taxonomy, name, slug, description, parent_id) VALUES(?,?,?,?,?)', tax, name, D.uniqueTermSlug(tax, b.slug || name), String(b.description || ''), Number(b.parent_id) || 0).lastInsertRowid);
  return D.get('SELECT * FROM terms WHERE id = ?', id);
});
route('PUT', '/api/terms/:id', 'manage_terms', async ({ req, params }) => {
  const b = await readJson(req); const t = D.get('SELECT * FROM terms WHERE id = ?', Number(params.id));
  if (!t) fail(404, 'No existe.');
  const name = String(b.name ?? t.name).trim() || t.name;
  const slug = b.slug !== undefined && b.slug !== t.slug ? D.uniqueTermSlug(t.taxonomy, b.slug || name, t.id) : t.slug;
  const parent = Number(b.parent_id ?? t.parent_id) || 0;
  D.run('UPDATE terms SET name=?, slug=?, description=?, parent_id=? WHERE id=?', name, slug, String(b.description ?? t.description), parent === t.id ? 0 : parent, t.id);
  return D.get('SELECT * FROM terms WHERE id = ?', t.id);
});
route('DELETE', '/api/terms/:id', 'manage_terms', ({ params }) => {
  const t = D.get('SELECT * FROM terms WHERE id = ?', Number(params.id));
  if (!t) return { ok: true };
  if (t.taxonomy === 'category') {
    const def = D.get("SELECT id FROM terms WHERE taxonomy='category' ORDER BY id LIMIT 1");
    if (def && def.id === t.id) fail(400, 'No se puede borrar la categoría por defecto.');
    // Las publicaciones que se quedan sin categoría pasan a la categoría por defecto
    const orphans = D.all(`SELECT post_id FROM term_relationships r WHERE term_id = ? AND NOT EXISTS (SELECT 1 FROM term_relationships r2 JOIN terms t2 ON t2.id=r2.term_id AND t2.taxonomy='category' WHERE r2.post_id=r.post_id AND r2.term_id != ?)`, t.id, t.id);
    for (const o of orphans) D.run('INSERT OR IGNORE INTO term_relationships(post_id, term_id) VALUES(?, ?)', o.post_id, def.id);
    D.run('UPDATE terms SET parent_id = ? WHERE parent_id = ?', t.parent_id, t.id);
  }
  D.run('DELETE FROM terms WHERE id = ?', t.id);
  return { ok: true };
});

// Medios
const mediaOut = (m) => ({ ...m, url: '/uploads/' + m.path, uploader: U.userById(m.uploaded_by)?.display_name || '' });
route('GET', '/api/media', 'upload', ({ q }) => {
  const where = []; const p = [];
  if (q.search) { where.push('(title LIKE ? OR original_name LIKE ?)'); p.push(`%${q.search}%`, `%${q.search}%`); }
  if (q.type) { where.push('mime LIKE ?'); p.push(q.type + '/%'); }
  return D.all(`SELECT * FROM media ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created DESC LIMIT 500`, ...p).map(mediaOut);
});
route('POST', '/api/media', 'upload', async ({ user, req }) => {
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
  const ext = UPLOAD_TYPES[mime];
  if (!ext) fail(415, 'Tipo de archivo no permitido.');
  const original = decodeURIComponent(String(req.headers['x-filename'] || 'archivo')).slice(0, 200);
  const buf = await readBody(req, 25 * 1024 * 1024);
  if (!buf.length) fail(400, 'Archivo vacío.');
  const d = new Date();
  const dir = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  fs.mkdirSync(path.join(D.UPLOAD_DIR, dir), { recursive: true });
  const base = D.slugify(original.replace(/\.[^.]+$/, '')) || 'archivo';
  let name = base + ext, i = 1;
  while (fs.existsSync(path.join(D.UPLOAD_DIR, dir, name))) name = `${base}-${i++}${ext}`;
  fs.writeFileSync(path.join(D.UPLOAD_DIR, dir, name), buf);
  const title = original.replace(/\.[^.]+$/, '');
  const id = Number(D.run('INSERT INTO media(path, original_name, mime, size, title, uploaded_by, created) VALUES(?,?,?,?,?,?,?)', `${dir}/${name}`, original, mime, buf.length, title, user.id, D.now()).lastInsertRowid);
  return mediaOut(D.get('SELECT * FROM media WHERE id = ?', id));
});
route('PUT', '/api/media/:id', 'upload', async ({ req, params }) => {
  const b = await readJson(req); const m = D.get('SELECT * FROM media WHERE id = ?', Number(params.id));
  if (!m) fail(404, 'No existe.');
  D.run('UPDATE media SET title=?, alt=? WHERE id=?', String(b.title ?? m.title).slice(0, 200), String(b.alt ?? m.alt).slice(0, 300), m.id);
  return mediaOut(D.get('SELECT * FROM media WHERE id = ?', m.id));
});
route('DELETE', '/api/media/:id', 'upload', ({ user, params }) => {
  const m = D.get('SELECT * FROM media WHERE id = ?', Number(params.id));
  if (!m) return { ok: true };
  if (m.uploaded_by !== user.id && !U.can(user, 'edit_others')) fail(403, 'No puedes borrar este archivo.');
  try { fs.unlinkSync(path.join(D.UPLOAD_DIR, m.path)); } catch { /* ya no existe */ }
  D.run('DELETE FROM media WHERE id = ?', m.id);
  D.run('UPDATE posts SET featured_media = 0 WHERE featured_media = ?', m.id);
  return { ok: true };
});

// Comentarios
route('GET', '/api/comments', 'moderate_comments', ({ q }) => {
  const status = ['pending', 'approved', 'spam', 'trash'].includes(q.status) ? q.status : null;
  const where = [status ? 'c.status = ?' : "c.status IN ('pending','approved')"]; const p = status ? [status] : [];
  if (q.search) { where.push('(c.content LIKE ? OR c.author_name LIKE ? OR c.author_email LIKE ?)'); p.push(`%${q.search}%`, `%${q.search}%`, `%${q.search}%`); }
  if (q.post) { where.push('c.post_id = ?'); p.push(Number(q.post)); }
  const items = D.all(`SELECT c.*, p.title post_title, p.slug post_slug, p.type post_type,
      (SELECT author_name FROM comments x WHERE x.id = c.parent_id) parent_author
    FROM comments c JOIN posts p ON p.id = c.post_id WHERE ${where.join(' AND ')} ORDER BY c.created DESC LIMIT 200`, ...p);
  const counts = { all: 0 };
  for (const r of D.all('SELECT status, COUNT(*) n FROM comments GROUP BY status')) { counts[r.status] = r.n; if (r.status === 'pending' || r.status === 'approved') counts.all += r.n; }
  return { items, counts };
});
route('POST', '/api/comments', 'moderate_comments', async ({ user, req }) => {
  const b = await readJson(req);
  const post = D.get('SELECT id FROM posts WHERE id = ?', Number(b.post_id));
  if (!post || !String(b.content || '').trim()) fail(400, 'Faltan datos.');
  if (b.parent_id) D.run("UPDATE comments SET status='approved' WHERE id = ? AND status='pending'", Number(b.parent_id));
  D.run("INSERT INTO comments(post_id, parent_id, user_id, author_name, author_email, content, status, created) VALUES(?,?,?,?,?,?,'approved',?)",
    post.id, Number(b.parent_id) || 0, user.id, user.display_name || user.login, user.email, String(b.content).slice(0, 65525), D.now());
  return { ok: true };
});
route('PUT', '/api/comments/:id', 'moderate_comments', async ({ req, params }) => {
  const b = await readJson(req); const c = D.get('SELECT * FROM comments WHERE id = ?', Number(params.id));
  if (!c) fail(404, 'No existe.');
  const status = ['pending', 'approved', 'spam', 'trash'].includes(b.status) ? b.status : c.status;
  D.run('UPDATE comments SET status=?, content=?, author_name=?, author_email=?, author_url=? WHERE id=?', status, String(b.content ?? c.content), String(b.author_name ?? c.author_name), String(b.author_email ?? c.author_email), String(b.author_url ?? c.author_url), c.id);
  return { ok: true };
});
route('DELETE', '/api/comments/:id', 'moderate_comments', ({ params }) => { D.run('DELETE FROM comments WHERE id = ?', Number(params.id)); return { ok: true }; });
route('POST', '/api/comments/bulk', 'moderate_comments', async ({ req }) => {
  const { ids = [], action } = await readJson(req);
  for (const id of ids.map(Number)) {
    if (action === 'delete') D.run('DELETE FROM comments WHERE id = ?', id);
    else if (['pending', 'approved', 'spam', 'trash'].includes(action)) D.run('UPDATE comments SET status=? WHERE id=?', action, id);
  }
  return { ok: true };
});

// Equipo
route('GET', '/api/users', 'edit_posts', ({ user, q }) => {
  const rows = D.all(`SELECT id, login, email, display_name, bio, role, created FROM users ${q.role ? 'WHERE role = ?' : ''} ORDER BY login`, ...(q.role ? [q.role] : []));
  return rows.map((u) => (U.can(user, 'manage_users') ? userOut(u) : { id: u.id, display_name: u.display_name, login: u.login }));
});
route('GET', '/api/roles', null, () => Object.entries(U.ROLES).map(([k, v]) => ({ key: k, label: v.label })));
route('POST', '/api/users', 'manage_users', async ({ req }) => {
  const b = await readJson(req);
  const login = String(b.login || '').trim();
  if (!/^[A-Za-z0-9_.@-]{3,60}$/.test(login)) fail(400, 'Nombre de usuario no válido (3-60 caracteres: letras, números, _ . @ -).');
  if (D.get('SELECT id FROM users WHERE lower(login) = lower(?)', login)) fail(409, 'Ese nombre de usuario ya existe.');
  if (b.email && D.get('SELECT id FROM users WHERE lower(email) = lower(?)', b.email)) fail(409, 'Ese correo ya está registrado.');
  if (String(b.password || '').length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres.');
  const role = U.ROLES[b.role] ? b.role : 'subscriber';
  const id = Number(D.run('INSERT INTO users(login, email, display_name, pass_hash, role, created) VALUES(?,?,?,?,?,?)', login, String(b.email || ''), String(b.display_name || login), D.hashPassword(String(b.password)), role, D.now()).lastInsertRowid);
  return userOut(U.userById(id));
});
route('PUT', '/api/users/:id', 'manage_users', async ({ user, req, params }) => {
  const b = await readJson(req); const u = U.userById(Number(params.id));
  if (!u) fail(404, 'No existe.');
  let role = U.ROLES[b.role] ? b.role : u.role;
  if (u.id === user.id && role !== 'administrator') fail(400, 'No puedes quitarte el rol de administrador a ti mismo.');
  D.run('UPDATE users SET display_name=?, email=?, bio=?, role=? WHERE id=?', String(b.display_name ?? u.display_name), String(b.email ?? u.email), String(b.bio ?? u.bio), role, u.id);
  if (b.password) {
    if (String(b.password).length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres.');
    D.run('UPDATE users SET pass_hash=? WHERE id=?', D.hashPassword(String(b.password)), u.id);
    D.run('DELETE FROM sessions WHERE user_id = ? AND ? != ?', u.id, u.id, user.id);
  }
  return userOut(U.userById(u.id));
});
route('DELETE', '/api/users/:id', 'manage_users', ({ user, params, q }) => {
  const id = Number(params.id);
  if (id === user.id) fail(400, 'No puedes borrar tu propio usuario.');
  const reassign = Number(q.reassign) || user.id;
  D.run('UPDATE posts SET author_id = ? WHERE author_id = ?', reassign, id);
  D.run('UPDATE media SET uploaded_by = ? WHERE uploaded_by = ?', reassign, id);
  D.run('DELETE FROM users WHERE id = ?', id);
  return { ok: true };
});

// Ajustes, menús y personalizador
const EDITABLE_OPTIONS = ['blogname', 'blogdescription', 'posts_per_page', 'show_on_front', 'page_on_front', 'page_for_posts', 'default_comment_status', 'comment_moderation', 'require_name_email', 'accent_color', 'show_sidebar', 'footer_text', 'header_layout', 'show_logo', 'color_scheme'];
route('GET', '/api/options', 'manage_options', () => D.getAllOptions());
route('PUT', '/api/options', 'manage_options', async ({ req }) => {
  const b = await readJson(req);
  for (const k of EDITABLE_OPTIONS) if (k in b) D.setOption(k, b[k]);
  return D.getAllOptions();
});
route('GET', '/api/menu', 'manage_options', () => {
  const items = D.getOption('menu_primary');
  return { auto: !Array.isArray(items), items: Array.isArray(items) ? items : [] };
});
route('PUT', '/api/menu', 'manage_options', async ({ req }) => {
  const b = await readJson(req);
  if (b.auto) { D.run("DELETE FROM options WHERE key='menu_primary'"); return { ok: true }; }
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 100).map((i) => ({
    type: ['page', 'post', 'category', 'custom'].includes(i.type) ? i.type : 'custom',
    object_id: Number(i.object_id) || 0, label: String(i.label || '').slice(0, 100),
    url: i.type === 'custom' ? (/^(https?:\/\/|\/|#|mailto:)/i.test(String(i.url)) ? String(i.url) : '#') : '', depth: i.depth ? 1 : 0,
  }));
  D.setOption('menu_primary', items);
  return { ok: true };
});
// Plantillas del constructor visual (secciones y páginas reutilizables)
const tplList = () => { const l = D.getOption('builder_templates'); return Array.isArray(l) ? l : []; };
route('GET', '/api/builder/templates', 'edit_pages', () => tplList().map(({ data, ...t }) => ({ ...t, data })));
route('POST', '/api/builder/templates', 'edit_pages', async ({ req, user }) => {
  const b = await readJson(req);
  const name = String(b.name || '').trim().slice(0, 80);
  if (!name) fail(400, 'Ponle un nombre a la plantilla.');
  const kind = b.kind === 'page' ? 'page' : 'section';
  const data = b.data;
  if (kind === 'page' ? !(data && Array.isArray(data.sections)) : !(data && Array.isArray(data.columns))) fail(400, 'Plantilla no válida.');
  const list = tplList();
  list.unshift({ id: crypto.randomBytes(6).toString('hex'), name, kind, data, author: user.display_name || user.login, created: D.now() });
  D.setOption('builder_templates', list.slice(0, 200));
  return list[0];
});
route('DELETE', '/api/builder/templates/:id', 'edit_pages', ({ params }) => {
  D.setOption('builder_templates', tplList().filter((t) => t.id !== params.id));
  return { ok: true };
});

C.registerApi(route, { need, fail, readJson });

route('POST', '/api/logout', null, ({ req }) => {
  endSession(req);
  return { ok: true, _cookie: clearCookie() };
});

async function handleApi(req, res, url, user) {
  if (url.pathname.startsWith('/api/auth/') && req.method === 'POST') return handleAuth(req, res, url);
  if (!user) return json(res, { error: req.authBearer ? 'Token no válido o caducado.' : 'Debes iniciar sesión.' }, 401, req.authBearer ? { 'WWW-Authenticate': 'Bearer error="invalid_token"' } : {});
  // Protección CSRF para sesiones con cookie: las peticiones que modifican datos deben llevar una cabecera propia
  // (fuerza una comprobación previa CORS). Las peticiones con token Bearer no usan cookies y no la necesitan.
  if (req.method !== 'GET' && !req.authBearer && req.headers['x-prensa'] !== '1') return json(res, { error: 'Petición no válida.' }, 403);
  for (const r of api) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    if (r.cap) need(user, r.cap);
    const out = await r.fn({ req, res, user, params: m.groups || {}, q: Object.fromEntries(url.searchParams) });
    if (out && out._cookie) { const c = out._cookie; delete out._cookie; return send(res, 200, JSON.stringify(out), 'application/json', { 'Set-Cookie': c }); }
    return json(res, out);
  }
  return json(res, { error: 'Ruta no encontrada.' }, 404);
}

// ---------- sitio público ----------
const LIVE_ROW = (slug) => D.get(`SELECT * FROM posts WHERE slug = ? AND ${U.LIVE}`, slug, U.nowIso());

async function handlePublic(req, res, url, user) {
  const opts = D.getAllOptions();
  const q = Object.fromEntries(url.searchParams);
  // Vista previa en vivo del personalizador (solo administradores)
  if (q._cp && U.can(user, 'manage_options')) { try { Object.assign(opts, JSON.parse(q._cp)); } catch { /* ignorar */ } }
  const ctx = { opts, user, path: url.pathname, query: q };
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const pageMatch = (s) => { const m = s.match(/^(.*?)\/page\/(\d+)$/); return m ? [m[1] || '/', Number(m[2])] : [s, 1]; };
  const [basePath, pageNum] = pageMatch(p);
  const out = (r) => send(res, r.status, r.html);

  if (req.method === 'POST' && /^\/[^/]+\/comment$/.test(p)) return postComment(req, res, p.split('/')[1], user, opts);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método no permitido');

  if (p === '/feed') return send(res, 200, T.renderFeed(opts, `http://${req.headers.host}`), 'application/rss+xml; charset=utf-8');
  if (basePath === '/' && q.s !== undefined) return out(T.renderList(ctx, { where: 'AND (p.title LIKE ? OR p.content LIKE ?)', params: [`%${q.s}%`, `%${q.s}%`], heading: `Resultados de búsqueda: <span>${U.esc(q.s)}</span>`, base: '/', page: pageNum, query: '?s=' + encodeURIComponent(q.s) }));
  if (q.p) { const x = D.get('SELECT slug FROM posts WHERE id = ?', Number(q.p)); if (x) return redirect(res, '/' + x.slug); }
  if (basePath === '/') {
    if (opts.show_on_front === 'page' && opts.page_on_front && pageNum === 1) {
      const front = D.get(`SELECT * FROM posts WHERE id = ? AND ${U.LIVE}`, Number(opts.page_on_front), U.nowIso());
      if (front) return out(T.renderSingle(ctx, front));
    }
    if (opts.show_on_front === 'page' && opts.page_on_front) return out(T.render404(ctx));
    return out(T.renderList(ctx, { base: '/', page: pageNum, home: true }));
  }
  let m;
  if ((m = basePath.match(/^\/(category|tag)\/([^/]+)$/))) {
    const tax = m[1] === 'tag' ? 'post_tag' : 'category';
    const term = D.get('SELECT * FROM terms WHERE taxonomy = ? AND slug = ?', tax, decodeURIComponent(m[2]));
    if (!term) return out(T.render404(ctx));
    const ids = [term.id, ...(tax === 'category' ? D.all('SELECT id FROM terms WHERE parent_id = ?', term.id).map((x) => x.id) : [])];
    return out(T.renderList(ctx, { where: `AND p.id IN (SELECT post_id FROM term_relationships WHERE term_id IN (${ids.map(() => '?').join(',')}))`, params: ids, heading: `${tax === 'category' ? 'Categoría' : 'Etiqueta'}: <span>${U.esc(term.name)}</span>`, description: U.esc(term.description), base: basePath, page: pageNum }));
  }
  if ((m = basePath.match(/^\/author\/([^/]+)$/))) {
    const a = D.get('SELECT * FROM users WHERE login = ?', decodeURIComponent(m[1]));
    if (!a) return out(T.render404(ctx));
    return out(T.renderList(ctx, { where: 'AND p.author_id = ?', params: [a.id], heading: `Autor: <span>${U.esc(a.display_name || a.login)}</span>`, description: U.esc(a.bio), base: basePath, page: pageNum }));
  }
  if ((m = basePath.match(/^\/(\d{4})(?:\/(\d{2}))?$/))) {
    const prefix = m[1] + (m[2] ? '-' + m[2] : '');
    const label = m[2] ? new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(`${m[1]}-${m[2]}-15`)) : m[1];
    return out(T.renderList(ctx, { where: 'AND p.published_at LIKE ?', params: [prefix + '%'], heading: `Archivo: <span>${U.esc(label)}</span>`, base: basePath, page: pageNum }));
  }
  if ((m = basePath.match(/^\/([^/]+)$/))) {
    const slug = decodeURIComponent(m[1]);
    let post = LIVE_ROW(slug);
    if (post && post.id === Number(opts.page_for_posts) && opts.show_on_front === 'page') return out(T.renderList(ctx, { heading: U.esc(post.title), base: basePath, page: pageNum }));
    if (pageNum > 1) return out(T.render404(ctx));
    if (!post) {
      // Contenido privado, borradores o programados: visibles para quien puede editarlos
      const any = D.get("SELECT * FROM posts WHERE slug = ? AND status != 'trash' ORDER BY id DESC", slug);
      if (any && (U.canEditPost(user, any) || (any.status === 'private' && U.can(user, 'edit_others')))) post = any;
    } else if (post.status === 'private' && !U.canEditPost(user, post)) post = null;
    if (post) return out(T.renderSingle(ctx, post));
  }
  return out(T.render404(ctx));
}

async function postComment(req, res, slug, user, opts) {
  const f = await readForm(req);
  const post = LIVE_ROW(decodeURIComponent(slug));
  if (!post || post.comment_status !== 'open') return send(res, 403, 'Los comentarios están cerrados.');
  if (f.website_hp) return redirect(res, '/' + post.slug); // trampa para bots
  const content = String(f.comment || '').trim();
  let name = user ? user.display_name || user.login : String(f.author || '').trim().slice(0, 245);
  const email = user ? user.email : String(f.email || '').trim().slice(0, 100);
  const url = user ? '' : (/^https?:\/\//i.test(f.url || '') ? String(f.url).slice(0, 200) : '');
  const back = (msg) => send(res, 400, T.layout({ opts, user, path: '/', query: {} }, { title: 'Error', body: `<div class="error-box"><h1>Error</h1><p>${U.esc(msg)}</p><p><a href="javascript:history.back()">« Volver</a></p></div>` }));
  if (!content) return back('Por favor, escribe un comentario.');
  if (!user && opts.require_name_email && (!name || !/^\S+@\S+\.\S+$/.test(email))) return back('Por favor, rellena los campos obligatorios (nombre, correo electrónico).');
  if (!name) name = 'Anónimo';
  const parent = Number(f.parent) || 0;
  const validParent = parent && D.get("SELECT id FROM comments WHERE id = ? AND post_id = ? AND status='approved'", parent, post.id) ? parent : 0;
  // Moderación: comentaristas que ya tienen un comentario aprobado se publican directamente
  const known = !user && email && D.get("SELECT id FROM comments WHERE lower(author_email) = lower(?) AND status='approved'", email);
  const status = U.can(user, 'moderate_comments') ? 'approved' : opts.comment_moderation ? 'pending' : (user || known) ? 'approved' : 'pending';
  const id = Number(D.run('INSERT INTO comments(post_id, parent_id, user_id, author_name, author_email, author_url, content, status, created) VALUES(?,?,?,?,?,?,?,?,?)',
    post.id, validParent, user ? user.id : 0, name, email, url, content.slice(0, 65525), status, D.now()).lastInsertRowid);
  return redirect(res, `/${post.slug}${status === 'pending' ? `?unapproved=${id}` : ''}#comment-${id}`);
}

// ---------- servidor ----------
async function app(req, res) {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/assets/') && serveStatic(res, PUBLIC_DIR, url.pathname.slice(8))) return;
    if (url.pathname.startsWith('/uploads/') && serveStatic(res, D.UPLOAD_DIR, decodeURIComponent(url.pathname.slice(9)))) return;
    if (url.pathname === '/favicon.ico') return send(res, 204, '');

    if (!D.isInstalled()) {
      if (url.pathname === '/install' && req.method === 'POST') {
        const f = await readForm(req);
        if (!/^[A-Za-z0-9_.@-]{3,60}$/.test(f.login || '')) return send(res, 400, installPage('Nombre de usuario no válido.'));
        if (String(f.password || '').length < 8) return send(res, 400, installPage('La contraseña debe tener al menos 8 caracteres.'));
        const uid = D.install({ blogname: String(f.blogname || '').trim(), login: f.login, email: f.email, password: f.password });
        return redirect(res, '/admin#/?welcome=1', { 'Set-Cookie': startSession(req, uid, true) });
      }
      if (url.pathname.startsWith('/api/')) return json(res, { error: 'Sitio no instalado' }, 503);
      if (url.pathname !== '/install') return redirect(res, '/install');
      return send(res, 200, installPage());
    }

    const user = currentUser(req);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url, user);

    if (url.pathname === '/install') return redirect(res, '/admin');
    // Lienzo del constructor visual: el tema real con un contenedor vacío que rellena el editor
    if (url.pathname === '/builder-frame') {
      if (!U.can(user, 'edit_pages')) return send(res, 403, 'No autorizado');
      const opts = D.getAllOptions();
      const html = T.layout({ opts, user, path: '/builder-frame', query: {} }, {
        title: 'Constructor', body: '<div id="tb-root"></div>', bodyClass: 'tb-builder-page tb-editing',
        fullBleed: true, bare: url.searchParams.get('template') === 'canvas', noDock: true,
        extraHead: '<link rel="stylesheet" href="/assets/builder-frame.css">',
      });
      return send(res, 200, html);
    }
    if (url.pathname === '/login') {
      if (req.method === 'POST') {
        const f = await readForm(req);
        const to = /^\/(?![/\\])/.test(f.redirect_to || '') ? f.redirect_to : '/admin';
        const rl = S.rateLimit(`login:${req.socket.remoteAddress}:${String(f.log || '').toLowerCase()}`);
        if (rl.blocked) return send(res, 429, loginPage(`Demasiados intentos fallidos. Vuelve a intentarlo en ${Math.ceil(rl.retryAfter / 60)} min.`, to, '', req), 'text/html; charset=utf-8', { 'Retry-After': String(rl.retryAfter) });
        const u = D.get('SELECT * FROM users WHERE lower(login) = lower(?) OR (email != \'\' AND lower(email) = lower(?))', f.log || '', f.log || '');
        if (!u || !D.verifyPassword(String(f.pwd || ''), u.pass_hash)) { rl.hit(); return send(res, 401, loginPage('Error: el nombre de usuario o la contraseña no son correctos.', to, '', req)); }
        rl.clear();
        endSession(req);
        return redirect(res, u.role === 'subscriber' && to.startsWith('/admin') ? '/mi-cuenta' : to, { 'Set-Cookie': startSession(req, u.id, f.remember === '1') });
      }
      const devOn = DEV.allowed(req, { tls: !!TLS });
      // En local se puede volver aquí con sesión iniciada para cambiar de perfil
      if (user && !devOn) return redirect(res, user.role === 'subscriber' ? '/mi-cuenta' : '/admin');
      return send(res, 200, loginPage('', url.searchParams.get('redirect_to') || '/admin', url.searchParams.get('loggedout') ? 'Has cerrado la sesión.' : '', req, user));
    }
    // Accesos rápidos de prueba (solo en local; si no se cumplen las condiciones responde 404)
    if (url.pathname === '/dev-login' && req.method === 'POST') {
      if (!DEV.allowed(req, { tls: !!TLS })) return send(res, 404, 'No encontrado');
      const origin = req.headers.origin;
      if (origin && (() => { try { return new URL(origin).host !== req.headers.host; } catch { return true; } })()) return send(res, 403, 'Origen no permitido');
      const f = await readForm(req);
      const r = DEV.ROLES.find((x) => x.role === f.role);
      if (!r) return redirect(res, '/login');
      endSession(req);
      const u = DEV.demoUser(r);
      return redirect(res, r.to, { 'Set-Cookie': startSession(req, u.id, false) });
    }
    if (url.pathname === '/logout' && req.method === 'POST') {
      endSession(req);
      return redirect(res, '/login?loggedout=1', { 'Set-Cookie': clearCookie() });
    }
    // Webhooks de las pasarelas (firma verificada; sin cookies)
    if (req.method === 'POST' && (url.pathname === '/webhooks/stripe' || url.pathname === '/webhooks/square')) {
      return await C.handleWebhook(req, res, url.pathname.split('/')[2], { readBody, json });
    }
    if (req.method === 'POST' && (url.pathname === '/webhooks/hub/stripe' || url.pathname === '/webhooks/hub/square')) {
      return await C.handleWebhook(req, res, url.pathname.split('/')[3], { readBody, json }, true);
    }
    // Servicio central Teducas Connect (solo responde si este servidor tiene credenciales de plataforma)
    if (await H.handle(req, res, url, { redirect, json, readBody }, C.baseUrl(req))) return;
    // Cursos, área del alumno, registro y pagos
    if (await C.handle(req, res, url, user, { send, redirect, json, readForm, readBody, startSession })) return;
    // Panel anterior: se sirve en /admin/clasico mientras dura la migración (y en /admin si React no está compilado)
    if (url.pathname === '/admin' || url.pathname === '/admin/' || url.pathname === '/admin/clasico') {
      if (!user) return redirect(res, '/login?redirect_to=/admin');
      return serveStatic(res, PUBLIC_DIR, 'admin.html') || send(res, 500, 'Falta admin.html');
    }
    if (url.pathname === '/preview' && req.method === 'POST') {
      if (!U.can(user, 'edit_posts')) return send(res, 403, 'No autorizado');
      const f = await readForm(req, 5e6);
      const opts = D.getAllOptions();
      let builder = null;
      if (f.builder) { try { const l = JSON.parse(f.builder); if (Array.isArray(l.sections)) { builder = JSON.stringify(l); f.content = TB.renderLayout(l); } } catch { /* diseño no válido */ } }
      const fake = { id: Number(f.id) || 0, type: f.type === 'page' ? 'page' : 'post', title: f.title || '', content: U.can(user, 'unfiltered_html') ? f.content || '' : U.sanitizeHtml(f.content), excerpt: '', author_id: user.id, featured_media: Number(f.featured_media) || 0, published_at: new Date().toISOString(), comment_status: 'closed', slug: 'preview', status: 'draft', builder };
      return send(res, 200, T.renderSingle({ opts, user, path: '/preview', query: {} }, fake, { preview: true }).html);
    }
    return await handlePublic(req, res, url, user);
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    if (url.pathname.startsWith('/api/')) return json(res, { error: err.message || 'Error interno' }, status);
    if (!res.headersSent) send(res, status, `<h1>Error ${status}</h1><p>${U.esc(status === 500 ? 'Error interno del servidor.' : err.message)}</p>`);
  }
}

// Al arrancar, se regenera el HTML de las páginas del constructor con el renderizador actual
// (así las mejoras del tema, como el modo claro/oscuro, llegan también a las páginas ya guardadas).
for (const p of D.all('SELECT id, author_id, content, builder FROM posts WHERE builder IS NOT NULL')) {
  try {
    let html = TB.renderLayout(JSON.parse(p.builder));
    if (!U.can(U.userById(p.author_id), 'unfiltered_html')) html = U.sanitizeHtml(html);
    if (html !== p.content) D.run('UPDATE posts SET content = ? WHERE id = ?', html, p.id);
  } catch (e) { console.error('[constructor] no se pudo regenerar la página', p.id, e.message); }
}

// ---------- Vistas en React (Next.js) ----------
// La lógica de negocio se comparte con las vistas de React a través de este objeto (mismo proceso, misma base de datos).
globalThis.__teducas = { D, U, S, C, T, TB, DEV, P: require('./lib/payments'), currentUser, startSession, isSecure, cookieName: COOKIE };

// React sirve las páginas (GET). Los formularios (POST), la API, los webhooks, los archivos y las
// secciones aún no migradas siguen en el código anterior. Esta lista se irá vaciando con la migración.
const LEGACY_ONLY = /^\/(admin\/clasico|login|logout|install|feed|preview|builder-frame|assets|uploads|api|pagos|webhooks|connect|dev-login|favicon\.ico)(\/|$)/;
let nextHandle = null;
function servedByReact(req) {
  const p = req.url.split('?')[0];
  if (p.startsWith('/_next/')) return true;
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  return !LEGACY_ONLY.test(p);
}
async function handler(req, res) {
  if (nextHandle && D.isInstalled() && servedByReact(req)) {
    // Datos de la petición para las vistas de React (se sobrescriben siempre: el navegador no puede inyectarlos)
    const u = new URL(req.url, 'http://localhost');
    delete req.headers['x-teducas-cp']; delete req.headers['x-teducas-path'];
    req.headers['x-teducas-path'] = u.pathname.replace(/\/+$/, '') || '/';
    if (u.searchParams.get('_cp')) req.headers['x-teducas-cp'] = u.searchParams.get('_cp');
    for (const [k, v] of Object.entries(S.securityHeaders(isSecure(req), { dev: process.env.NEXT_DEV === '1' }))) res.setHeader(k, v);
    try { return await nextHandle(req, res); } catch (e) { console.error('[react]', e); if (!res.headersSent) return send(res, 500, '<h1>Error 500</h1>'); return; }
  }
  return app(req, res);
}
async function startReact() {
  if (process.env.TEDUCAS_REACT === '0') return;
  let next;
  try { next = require('next'); } catch { return; } // Next.js no instalado: todo lo sirve el código anterior
  const dev = process.env.NEXT_DEV === '1';
  if (!dev && !fs.existsSync(path.join(__dirname, '.next', 'BUILD_ID'))) { console.warn('[react] Falta compilar las vistas de React (npm run build). Se usan las vistas anteriores.'); return; }
  const nextApp = next({ dev, dir: __dirname, quiet: !dev });
  await nextApp.prepare();
  nextHandle = nextApp.getRequestHandler();
}

// HTTPS nativo si se indican TLS_CERT y TLS_KEY; si no, HTTP (para usar detrás de un proxy con TLS).
const server = TLS ? https.createServer({ ...TLS, minVersion: 'TLSv1.2' }, handler) : http.createServer(handler);
server.headersTimeout = 20000;
server.requestTimeout = 60000;
startReact()
  .catch((e) => console.error('[react] No se pudo iniciar Next.js; se usan las vistas anteriores:', e.message))
  .finally(() => server.listen(PORT, () => console.log(`Teducas en marcha → ${TLS ? 'https' : 'http'}://localhost:${PORT}  (panel: /admin)${nextHandle ? ' · vistas React activas' : ''}`)));
if (TLS && process.env.HTTP_REDIRECT_PORT) {
  http.createServer((req, res) => { res.writeHead(301, { Location: `https://${String(req.headers.host || 'localhost').replace(/:\d+$/, '')}${PORT === 443 ? '' : ':' + PORT}${req.url}` }); res.end(); })
    .listen(Number(process.env.HTTP_REDIRECT_PORT));
}
module.exports = server;
