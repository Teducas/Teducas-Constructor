'use strict';
// Cursos: modelo de datos, API del panel, páginas públicas, matrículas y compra.
const D = require('./db');
const U = require('./util');
const T = require('./theme');
const P = require('./payments');
const S = require('./security');
const H = require('./hub');
const TB = require('../public/builder-render');

const esc = U.esc;
const LEVELS = { '': '', inicial: 'Nivel inicial', intermedio: 'Nivel intermedio', avanzado: 'Nivel avanzado' };

// ---------- utilidades de datos ----------
function money(cents, currency) {
  if (!cents) return 'Gratis';
  try { return new Intl.NumberFormat('es-ES', { style: 'currency', currency, minimumFractionDigits: P.ZERO_DECIMAL.has(currency) ? 0 : 2 }).format(cents / 100); }
  catch { return `${(cents / 100).toFixed(2)} ${currency}`; }
}
const lessonsOf = (courseId) => D.all('SELECT * FROM lessons WHERE course_id = ? ORDER BY position, id', courseId);
const isEnrolled = (user, courseId) => !!user && !!D.get('SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?', user.id, courseId);
const canManage = (user) => U.can(user, 'manage_courses');
const canAccessLesson = (user, course, lesson) => !!lesson.is_preview || canManage(user) || isEnrolled(user, course.id);
function progress(userId, courseId) {
  const total = D.get('SELECT COUNT(*) n FROM lessons WHERE course_id = ?', courseId).n;
  const done = D.get('SELECT COUNT(*) n FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?', userId, courseId).n;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
function enroll(userId, courseId, source = 'manual', orderId = null) {
  D.run('INSERT OR IGNORE INTO enrollments(user_id, course_id, source, order_id, created) VALUES(?,?,?,?,?)', userId, courseId, source, orderId, D.now());
}
// Marca un pedido como pagado y matricula al alumno (idempotente)
function fulfillOrder(orderId, note = '') {
  const o = D.get('SELECT * FROM orders WHERE id = ?', orderId);
  if (!o) return null;
  if (o.status !== 'paid') {
    D.run("UPDATE orders SET status='paid', paid_at=?, note=? WHERE id=? AND status != 'paid'", D.now(), String(note).slice(0, 300), o.id);
    if (o.user_id && o.course_id) enroll(o.user_id, o.course_id, o.provider, o.id);
  }
  return D.get('SELECT * FROM orders WHERE id = ?', orderId);
}
function uniqueCourseSlug(wanted, excludeId = 0) {
  const base = D.slugify(wanted) || 'curso';
  let slug = base, i = 2;
  while (D.get('SELECT id FROM courses WHERE slug = ? AND id != ?', slug, excludeId)) slug = `${base}-${i++}`;
  return slug;
}
function courseOut(c, full = false) {
  const stats = D.get(`SELECT (SELECT COUNT(*) FROM lessons WHERE course_id = ?) lessons, (SELECT COALESCE(SUM(duration_min),0) FROM lessons WHERE course_id = ?) minutes,
    (SELECT COUNT(*) FROM enrollments WHERE course_id = ?) students, (SELECT COALESCE(SUM(amount_cents),0) FROM orders WHERE course_id = ? AND status='paid') revenue`, c.id, c.id, c.id, c.id);
  const out = { ...c, cover_url: U.mediaUrl(c.cover_media), link: `/cursos/${c.slug}`, price_label: money(c.price_cents, c.currency), ...stats, revenue_label: money(stats.revenue, c.currency) };
  if (full) out.lessons = lessonsOf(c.id).map((l) => ({ ...l, is_preview: !!l.is_preview, attachment_url: U.mediaUrl(l.attachment_media) }));
  return out;
}
const fmtDuration = (min) => (!min ? '' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);

// ---------- API del panel ----------
function registerApi(route, { need, fail, readJson }) {
  const getCourse = (id) => D.get('SELECT * FROM courses WHERE id = ?', Number(id)) || fail(404, 'Curso no encontrado.');
  const clean = (user, html) => (U.can(user, 'unfiltered_html') ? String(html || '') : U.sanitizeHtml(html));

  route('GET', '/api/courses', 'manage_courses', ({ q }) => {
    const where = q.status && q.status !== 'all' ? 'WHERE status = ?' : '';
    return D.all(`SELECT * FROM courses ${where} ORDER BY modified DESC`, ...(where ? [q.status] : [])).map((c) => courseOut(c));
  });
  route('GET', '/api/courses/:id', 'manage_courses', ({ params }) => courseOut(getCourse(params.id), true));
  function saveCourse(user, body, existing) {
    const t = D.now();
    const title = String(body.title ?? existing?.title ?? '').trim().slice(0, 200);
    if (!title) fail(400, 'El curso necesita un título.');
    const price = Math.round(Number(body.price ?? (existing ? existing.price_cents / 100 : 0)) * 100);
    if (!Number.isFinite(price) || price < 0 || price > 100000000) fail(400, 'El precio no es válido.');
    if (price > 0 && price < 50) fail(400, 'El precio mínimo para cobrar es 0,50.');
    const currency = P.CURRENCIES.includes(body.currency) ? body.currency : existing?.currency || P.settings().currency;
    const status = ['draft', 'publish'].includes(body.status) ? body.status : existing?.status || 'draft';
    const slug = body.slug && body.slug !== existing?.slug ? uniqueCourseSlug(body.slug, existing?.id || 0) : existing?.slug || uniqueCourseSlug(title);
    const v = [title, slug, String(body.subtitle ?? existing?.subtitle ?? '').slice(0, 300), clean(user, body.description ?? existing?.description ?? ''),
      Number(body.cover_media ?? existing?.cover_media ?? 0) || 0, price, currency, LEVELS[body.level] !== undefined ? body.level : existing?.level || '', status];
    if (existing) {
      D.run('UPDATE courses SET title=?, slug=?, subtitle=?, description=?, cover_media=?, price_cents=?, currency=?, level=?, status=?, modified=? WHERE id=?', ...v, t, existing.id);
      return existing.id;
    }
    return Number(D.run('INSERT INTO courses(title, slug, subtitle, description, cover_media, price_cents, currency, level, status, author_id, created, modified) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', ...v, user.id, t, t).lastInsertRowid);
  }
  route('POST', '/api/courses', 'manage_courses', async ({ user, req }) => courseOut(D.get('SELECT * FROM courses WHERE id = ?', saveCourse(user, await readJson(req), null)), true));
  route('PUT', '/api/courses/:id', 'manage_courses', async ({ user, req, params }) => {
    const c = getCourse(params.id);
    saveCourse(user, await readJson(req), c);
    return courseOut(getCourse(c.id), true);
  });
  route('DELETE', '/api/courses/:id', 'manage_courses', ({ params }) => {
    const c = getCourse(params.id);
    if (D.get("SELECT 1 FROM orders WHERE course_id = ? AND status = 'paid'", c.id)) fail(409, 'Este curso tiene ventas. Pásalo a borrador en lugar de borrarlo para conservar el historial.');
    D.run('DELETE FROM courses WHERE id = ?', c.id);
    return { ok: true };
  });
  // Lecciones
  function lessonValues(user, b, ex) {
    const title = String(b.title ?? ex?.title ?? '').trim().slice(0, 200) || 'Lección sin título';
    const video = String(b.video_url ?? ex?.video_url ?? '').trim();
    if (video && !/^(https:\/\/|\/uploads\/)/.test(video)) fail(400, 'El enlace del vídeo debe empezar por https:// o ser un archivo de la biblioteca.');
    return [title, clean(user, b.content ?? ex?.content ?? ''), video, Number(b.attachment_media ?? ex?.attachment_media ?? 0) || 0,
      Math.max(0, Math.min(1000, Number(b.duration_min ?? ex?.duration_min ?? 0) || 0)), (b.is_preview ?? ex?.is_preview) ? 1 : 0];
  }
  route('POST', '/api/courses/:id/lessons', 'manage_courses', async ({ user, req, params }) => {
    const c = getCourse(params.id);
    const b = await readJson(req);
    const pos = D.get('SELECT COALESCE(MAX(position), -1) + 1 p FROM lessons WHERE course_id = ?', c.id).p;
    const t = D.now();
    const id = Number(D.run('INSERT INTO lessons(title, content, video_url, attachment_media, duration_min, is_preview, course_id, position, created, modified) VALUES(?,?,?,?,?,?,?,?,?,?)', ...lessonValues(user, b, null), c.id, pos, t, t).lastInsertRowid);
    D.run('UPDATE courses SET modified = ? WHERE id = ?', t, c.id);
    return { ...D.get('SELECT * FROM lessons WHERE id = ?', id), is_preview: !!b.is_preview };
  });
  route('PUT', '/api/lessons/:id', 'manage_courses', async ({ user, req, params }) => {
    const l = D.get('SELECT * FROM lessons WHERE id = ?', Number(params.id)) || fail(404, 'Lección no encontrada.');
    D.run('UPDATE lessons SET title=?, content=?, video_url=?, attachment_media=?, duration_min=?, is_preview=?, modified=? WHERE id=?', ...lessonValues(user, await readJson(req), l), D.now(), l.id);
    const r = D.get('SELECT * FROM lessons WHERE id = ?', l.id);
    return { ...r, is_preview: !!r.is_preview, attachment_url: U.mediaUrl(r.attachment_media) };
  });
  route('DELETE', '/api/lessons/:id', 'manage_courses', ({ params }) => { D.run('DELETE FROM lessons WHERE id = ?', Number(params.id)); return { ok: true }; });
  route('PUT', '/api/courses/:id/lessons/order', 'manage_courses', async ({ req, params }) => {
    const c = getCourse(params.id);
    const { ids = [] } = await readJson(req);
    ids.map(Number).forEach((lid, i) => D.run('UPDATE lessons SET position = ? WHERE id = ? AND course_id = ?', i, lid, c.id));
    return { ok: true };
  });
  // Alumnos
  route('GET', '/api/courses/:id/students', 'manage_courses', ({ params }) => {
    const c = getCourse(params.id);
    return D.all(`SELECT u.id, u.login, u.email, u.display_name, e.source, e.created FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.course_id = ? ORDER BY e.created DESC`, c.id)
      .map((s) => ({ ...s, progress: progress(s.id, c.id) }));
  });
  route('POST', '/api/courses/:id/students', 'manage_courses', async ({ req, params }) => {
    const c = getCourse(params.id);
    const { who = '' } = await readJson(req);
    const u = D.get('SELECT id FROM users WHERE lower(login) = lower(?) OR lower(email) = lower(?)', who, who) || fail(404, 'No hay ningún usuario con ese nombre o correo.');
    enroll(u.id, c.id, 'manual');
    return { ok: true };
  });
  route('DELETE', '/api/courses/:id/students/:uid', 'manage_courses', ({ params }) => {
    D.run('DELETE FROM enrollments WHERE course_id = ? AND user_id = ?', Number(params.id), Number(params.uid));
    return { ok: true };
  });
  // Ventas
  route('GET', '/api/orders', 'manage_courses', ({ q }) => {
    const where = []; const p = [];
    if (q.status && q.status !== 'all') { where.push('o.status = ?'); p.push(q.status); }
    if (q.provider) { where.push('o.provider = ?'); p.push(q.provider); }
    const items = D.all(`SELECT o.*, u.display_name, u.login FROM orders o LEFT JOIN users u ON u.id = o.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.created DESC LIMIT 300`, ...p)
      .map((o) => ({ ...o, amount_label: money(o.amount_cents, o.currency) }));
    const totals = D.all("SELECT currency, SUM(amount_cents) cents, COUNT(*) n FROM orders WHERE status = 'paid' GROUP BY currency").map((r) => ({ ...r, label: money(r.cents, r.currency) }));
    const counts = {}; for (const r of D.all('SELECT status, COUNT(*) n FROM orders GROUP BY status')) counts[r.status] = r.n;
    return { items, totals, counts };
  });
  // Ajustes de pago (solo administradores)
  route('GET', '/api/payments/settings', 'manage_payments', () => P.publicSettings());
  route('PUT', '/api/payments/settings', 'manage_payments', async ({ req }) => P.update(await readJson(req)));
  route('POST', '/api/payments/test', 'manage_payments', async ({ req }) => P.testConnection((await readJson(req)).provider));
  // Conexión con un clic: devuelve la URL de autorización de Stripe/Square con un "state" firmado y de un solo uso
  route('POST', '/api/payments/connect/:provider/start', 'manage_payments', ({ user, params, req }) => {
    const prov = params.provider;
    if (prov !== 'stripe' && prov !== 'square') fail(404, 'Pasarela desconocida.');
    const state = S.signJwt({ typ: 'oauth', sub: String(user.id), prov }, 600);
    const ret = `${baseUrl(req)}/pagos/conectar/${prov}/vuelta`;
    // Sin credenciales de plataforma en esta web, el clic pasa por el servicio central Teducas Connect
    if (!(prov === 'stripe' ? P.stripePlatformReady() : P.squarePlatformReady())) return { url: P.hubStartUrl(prov, ret, state) };
    return { url: prov === 'stripe' ? P.stripeAuthorizeUrl(state, ret) : P.squareAuthorizeUrl(state) };
  });
  route('POST', '/api/payments/connect/:provider/disconnect', 'manage_payments', async ({ params }) => {
    if (params.provider === 'stripe') return P.stripeDisconnect();
    if (params.provider === 'square') return P.squareDisconnect();
    return fail(404, 'Pasarela desconocida.');
  });
  // Área del alumno (cualquier usuario con sesión)
  route('GET', '/api/my/courses', null, ({ user }) => D.all('SELECT c.* FROM courses c JOIN enrollments e ON e.course_id = c.id WHERE e.user_id = ? ORDER BY e.created DESC', user.id)
    .map((c) => ({ ...courseOut(c), progress: progress(user.id, c.id) })));
}

// ---------- páginas públicas ----------
const page = (ctx, title, body, extra = {}) => T.layout(ctx, { title, body, bodyClass: 'cx-page', fullBleed: true, ...extra });
function card(c) {
  const o = courseOut(c);
  return `<a class="cx-card" href="${esc(o.link)}">
    <div class="cx-card-img">${o.cover_url ? `<img src="${esc(o.cover_url)}" alt="" loading="lazy">` : '<img src="/assets/placeholder.svg" alt="" loading="lazy">'}${c.level ? `<span class="cx-level">${esc(LEVELS[c.level])}</span>` : ''}</div>
    <div class="cx-card-body"><h3>${esc(c.title)}</h3>${c.subtitle ? `<p>${esc(c.subtitle)}</p>` : ''}
    <div class="cx-card-foot"><span>${o.lessons} ${o.lessons === 1 ? 'lección' : 'lecciones'}${o.minutes ? ' · ' + fmtDuration(o.minutes) : ''}</span><b>${esc(o.price_label)}</b></div></div></a>`;
}
function catalogPage(ctx) {
  const list = D.all("SELECT * FROM courses WHERE status = 'publish' ORDER BY created DESC");
  const body = `<section class="cx-hero"><div class="wrap"><p class="kicker">Catálogo</p><h1>Cursos</h1><p class="cx-lead">Aprende a tu ritmo con clases prácticas, desde cualquier dispositivo.</p></div></section>
    <div class="wrap cx-wrap">${list.length ? `<div class="cx-grid">${list.map(card).join('')}</div>` : '<div class="no-results"><p>Muy pronto publicaremos nuestros primeros cursos.</p></div>'}</div>`;
  return page(ctx, 'Cursos', body);
}
function curriculum(c, user, lessons, currentId = 0, compact = false) {
  const done = user ? new Set(D.all('SELECT lesson_id FROM lesson_progress WHERE user_id = ?', user.id).map((r) => r.lesson_id)) : new Set();
  const access = canManage(user) || isEnrolled(user, c.id);
  return `<ol class="cx-lessons${compact ? ' compact' : ''}">${lessons.map((l, i) => {
    const open = access || l.is_preview;
    const state = done.has(l.id) ? '<span class="cx-state done" title="Completada">✓</span>' : open ? `<span class="cx-state">${i + 1}</span>` : '<span class="cx-state locked" title="Bloqueada">🔒</span>';
    const inner = `${state}<span class="cx-l-title">${esc(l.title)}</span>${l.is_preview && !access ? '<span class="cx-badge">Vista previa</span>' : ''}${l.duration_min ? `<span class="cx-l-dur">${fmtDuration(l.duration_min)}</span>` : ''}`;
    return `<li class="${l.id === currentId ? 'current' : ''}${open ? '' : ' locked'}">${open ? `<a href="/cursos/${esc(c.slug)}/leccion/${l.id}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
  }).join('') || '<li class="cx-empty">Este curso todavía no tiene lecciones.</li>'}</ol>`;
}
function detailPage(ctx, c, flash = '') {
  const user = ctx.user;
  const o = courseOut(c);
  const lessons = lessonsOf(c.id);
  const enrolled = isEnrolled(user, c.id);
  const providers = P.enabledProviders();
  let buy;
  if (enrolled || canManage(user)) {
    const pr = user ? progress(user.id, c.id) : { pct: 0 };
    const doneIds = user ? new Set(D.all('SELECT lesson_id FROM lesson_progress WHERE user_id = ?', user.id).map((r) => r.lesson_id)) : new Set();
    const next = lessons.find((l) => !doneIds.has(l.id)) || lessons[0];
    buy = `<div class="cx-progress"><div><span>Tu progreso</span><b>${pr.pct}%</b></div><i style="width:${pr.pct}%"></i></div>
      ${next ? `<a class="btn cx-full" href="/cursos/${esc(c.slug)}/leccion/${next.id}">${pr.pct ? 'Continuar el curso' : 'Empezar el curso'}</a>` : '<p class="muted">Aún no hay lecciones.</p>'}
      ${!enrolled ? '<p class="cx-note">Ves el contenido completo porque gestionas los cursos.</p>' : ''}`;
  } else if (!c.price_cents) {
    buy = user ? `<form method="post" action="/cursos/${esc(c.slug)}/comprar"><button class="btn cx-full" name="provider" value="free">Inscribirme gratis</button></form>`
      : `<a class="btn cx-full" href="/registro?redirect=${encodeURIComponent('/cursos/' + c.slug)}">Crear cuenta e inscribirme</a><p class="cx-note">¿Ya tienes cuenta? <a href="/login?redirect_to=${encodeURIComponent('/cursos/' + c.slug)}">Accede</a></p>`;
  } else if (!providers.length) {
    buy = '<p class="cx-note">Las compras no están disponibles en este momento.</p>';
  } else if (!user) {
    buy = `<a class="btn cx-full" href="/registro?redirect=${encodeURIComponent('/cursos/' + c.slug)}">Crear cuenta y comprar</a><p class="cx-note">¿Ya tienes cuenta? <a href="/login?redirect_to=${encodeURIComponent('/cursos/' + c.slug)}">Accede</a></p>`;
  } else {
    const LBL = { stripe: 'Pagar con tarjeta', square: 'Pagar con Square', demo: 'Pago de prueba (sin cargo)' };
    buy = `<form method="post" action="/cursos/${esc(c.slug)}/comprar" class="cx-pay">${providers.map((p, i) => `<button class="btn cx-full${i ? ' secondary' : ''}" name="provider" value="${p}">${LBL[p]}</button>`).join('')}</form>
      <p class="cx-secure">🔒 Pago cifrado y procesado por ${providers.filter((p) => p !== 'demo').map((p) => (p === 'stripe' ? 'Stripe' : 'Square')).join(' o ') || 'la pasarela de pruebas'}. No guardamos los datos de tu tarjeta.</p>`;
  }
  const previews = lessons.filter((l) => l.is_preview).length;
  const body = `${flash ? `<div class="cx-flash">${flash}</div>` : ''}
  <section class="cx-detail-hero"><div class="wrap cx-detail-grid">
    <div class="cx-detail-info"><a class="cx-back" href="/cursos">← Todos los cursos</a>${c.level ? `<p class="kicker">${esc(LEVELS[c.level])}</p>` : ''}
      <h1>${esc(c.title)}</h1>${c.subtitle ? `<p class="cx-lead">${esc(c.subtitle)}</p>` : ''}
      <ul class="cx-facts"><li>📚 ${o.lessons} ${o.lessons === 1 ? 'lección' : 'lecciones'}</li>${o.minutes ? `<li>⏱️ ${fmtDuration(o.minutes)}</li>` : ''}${previews ? `<li>👀 ${previews} de vista previa gratis</li>` : ''}<li>♾️ Acceso de por vida</li></ul></div>
    <aside class="cx-buy">${o.cover_url ? `<img src="${esc(o.cover_url)}" alt="">` : '<img src="/assets/placeholder.svg" alt="">'}
      <div class="cx-buy-body"><div class="cx-price">${esc(o.price_label)}</div>${buy}</div></aside>
  </div></section>
  <div class="wrap cx-body"><div class="cx-desc entry-content">${c.description || '<p>Pronto añadiremos la descripción de este curso.</p>'}</div>
    <section class="cx-curriculum"><h2>Contenido del curso</h2>${curriculum(c, user, lessons)}</section></div>`;
  return page(ctx, c.title, body, { editLink: canManage(user) ? `<a href="/admin#/course/${c.id}">✎ Editar curso</a>` : '' });
}
function lessonPage(ctx, c, l) {
  const user = ctx.user;
  const lessons = lessonsOf(c.id);
  const i = lessons.findIndex((x) => x.id === l.id);
  const prev = lessons[i - 1]; const next = lessons[i + 1];
  const done = user && D.get('SELECT 1 FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', user.id, l.id);
  const video = TB.videoEmbed(l.video_url);
  const att = U.mediaUrl(l.attachment_media);
  const pr = user ? progress(user.id, c.id) : null;
  const enrolled = isEnrolled(user, c.id);
  const body = `<div class="cx-player-layout">
    <article class="cx-player">
      ${video ? `<div class="cx-video">${video}</div>` : ''}
      <header class="cx-lesson-head"><p class="kicker">Lección ${i + 1} de ${lessons.length}${l.duration_min ? ' · ' + fmtDuration(l.duration_min) : ''}</p><h1>${esc(l.title)}</h1></header>
      <div class="entry-content">${l.content || ''}</div>
      ${att ? `<p><a class="cx-attach" href="${esc(att)}" download>📎 Descargar material de la lección</a></p>` : ''}
      ${!enrolled && l.is_preview && !canManage(user) ? `<div class="cx-upsell"><b>¿Te gusta esta clase?</b> <span>Accede al curso completo por ${esc(money(c.price_cents, c.currency))}.</span><a class="btn" href="/cursos/${esc(c.slug)}">Ver el curso</a></div>` : ''}
      <nav class="cx-lesson-nav">
        ${prev ? `<a class="cx-nav-btn" href="/cursos/${esc(c.slug)}/leccion/${prev.id}">← Anterior</a>` : '<span></span>'}
        ${enrolled ? `<form method="post" action="/cursos/${esc(c.slug)}/leccion/${l.id}/completar"><button class="btn${done ? ' secondary' : ''}" name="done" value="${done ? '0' : '1'}">${done ? '✓ Completada' : 'Marcar como completada'}</button></form>` : '<span></span>'}
        ${next ? `<a class="cx-nav-btn" href="/cursos/${esc(c.slug)}/leccion/${next.id}">Siguiente →</a>` : '<span></span>'}
      </nav>
    </article>
    <aside class="cx-outline"><a class="cx-outline-title" href="/cursos/${esc(c.slug)}">${esc(c.title)}</a>
      ${pr && enrolled ? `<div class="cx-progress small"><div><span>Progreso</span><b>${pr.pct}%</b></div><i style="width:${pr.pct}%"></i></div>` : ''}
      ${curriculum(c, user, lessons, l.id, true)}</aside>
  </div>`;
  return page(ctx, `${l.title} · ${c.title}`, body);
}
function accountPage(ctx, flash = '') {
  const user = ctx.user;
  const mine = D.all('SELECT c.* FROM courses c JOIN enrollments e ON e.course_id = c.id WHERE e.user_id = ? ORDER BY e.created DESC', user.id);
  const orders = D.all('SELECT * FROM orders WHERE user_id = ? ORDER BY created DESC LIMIT 50', user.id);
  const ST = { paid: 'Pagado', pending: 'Pendiente', failed: 'Fallido', refunded: 'Reembolsado' };
  const body = `${flash ? `<div class="cx-flash">${flash}</div>` : ''}
  <section class="cx-hero small"><div class="wrap"><p class="kicker">Mi cuenta</p><h1>Hola, ${esc(user.display_name || user.login)}</h1><p class="cx-lead">Aquí tienes tus cursos y tus compras.</p></div></section>
  <div class="wrap cx-wrap">
    <h2 class="cx-h2">Mis cursos</h2>
    ${mine.length ? `<div class="cx-grid">${mine.map((c) => { const pr = progress(user.id, c.id); return card(c).replace('</div></a>', `<div class="cx-progress small"><div><span>Progreso</span><b>${pr.pct}%</b></div><i style="width:${pr.pct}%"></i></div></div></a>`); }).join('')}</div>`
      : '<div class="no-results"><p>Todavía no estás inscrito en ningún curso.</p><a class="btn" href="/cursos">Explorar cursos</a></div>'}
    ${orders.length ? `<h2 class="cx-h2">Mis compras</h2><div class="cx-table-wrap"><table class="cx-table"><thead><tr><th>Fecha</th><th>Curso</th><th>Importe</th><th>Método</th><th>Estado</th></tr></thead><tbody>
      ${orders.map((o) => `<tr><td>${U.formatDate(o.created)}</td><td>${esc(o.course_title)}</td><td>${esc(money(o.amount_cents, o.currency))}</td><td>${{ stripe: 'Tarjeta (Stripe)', square: 'Square', demo: 'Prueba', free: 'Gratis' }[o.provider] || esc(o.provider)}</td><td><span class="cx-st ${o.status}">${ST[o.status] || esc(o.status)}</span></td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="cx-account-actions">${U.can(user, 'edit_posts') ? '<a class="btn secondary" href="/admin">Ir al panel</a>' : '<a class="btn secondary" href="/admin#/profile">Editar mi perfil</a>'}
      <form method="post" action="/logout"><button class="btn secondary">Cerrar sesión</button></form></div>
  </div>`;
  return page(ctx, 'Mi cuenta', body);
}
function registerPage(ctx, { error = '', values = {}, redirectTo = '/mi-cuenta' } = {}) {
  const body = `<section class="cx-auth"><div class="cx-auth-card">
    <p class="kicker">Únete a ${esc(ctx.opts.blogname)}</p><h1>Crea tu cuenta</h1><p class="cx-lead">Accede a tus cursos desde cualquier dispositivo.</p>
    ${error ? `<div class="cx-error">${esc(error)}</div>` : ''}
    <form method="post" action="/registro" class="comment-form cx-form" novalidate>
      <p><label for="r-name">Nombre</label><input id="r-name" name="name" required maxlength="80" autocomplete="name" value="${esc(values.name || '')}"></p>
      <p><label for="r-email">Correo electrónico</label><input id="r-email" name="email" type="email" required maxlength="120" autocomplete="email" value="${esc(values.email || '')}"></p>
      <p><label for="r-pass">Contraseña</label><input id="r-pass" name="password" type="password" required minlength="8" autocomplete="new-password" aria-describedby="r-pass-hint"><small id="r-pass-hint">Mínimo 8 caracteres.</small></p>
      <p class="hp" aria-hidden="true"><label>No rellenar <input name="website_hp" tabindex="-1" autocomplete="off"></label></p>
      <input type="hidden" name="redirect" value="${esc(redirectTo)}">
      <p><button class="btn cx-full" type="submit">Crear mi cuenta</button></p>
      <p class="cx-note">¿Ya tienes cuenta? <a href="/login?redirect_to=${encodeURIComponent(redirectTo)}">Accede</a></p>
    </form></div></section>`;
  return page(ctx, 'Crear cuenta', body);
}
function messagePage(ctx, title, html, refresh = 0) {
  return page(ctx, title, `<section class="cx-auth"><div class="cx-auth-card cx-center">${html}</div></section>`, refresh ? { extraHead: `<meta http-equiv="refresh" content="${refresh}">` } : {});
}

// ---------- rutas públicas ----------
const safeRedirect = (to, fallback) => (/^\/(?![/\\])/.test(to || '') ? to : fallback);
function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const proto = req.socket.encrypted ? 'https' : (process.env.TRUST_PROXY && String(req.headers['x-forwarded-proto'] || '').split(',')[0]) || 'http';
  return `${proto}://${req.headers.host}`;
}

async function handle(req, res, url, user, h) {
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const opts = D.getAllOptions();
  const ctx = { opts, user, path: p, query: Object.fromEntries(url.searchParams) };
  const out = (html, status = 200) => h.send(res, status, html);
  const ip = req.socket.remoteAddress || '';
  let m;

  if (p === '/cursos' && req.method === 'GET') return out(catalogPage(ctx)), true;
  if ((m = p.match(/^\/cursos\/([^/]+)$/)) && req.method === 'GET') {
    const c = D.get('SELECT * FROM courses WHERE slug = ?', decodeURIComponent(m[1]));
    if (!c || (c.status !== 'publish' && !canManage(user))) return out(T.render404(ctx).html, 404), true;
    return out(detailPage(ctx, c)), true;
  }
  if ((m = p.match(/^\/cursos\/([^/]+)\/leccion\/(\d+)(\/completar)?$/))) {
    const c = D.get('SELECT * FROM courses WHERE slug = ?', decodeURIComponent(m[1]));
    const l = c && D.get('SELECT * FROM lessons WHERE id = ? AND course_id = ?', Number(m[2]), c.id);
    if (!c || !l || (c.status !== 'publish' && !canManage(user))) return out(T.render404(ctx).html, 404), true;
    if (!canAccessLesson(user, c, l)) {
      if (!user) return h.redirect(res, `/login?redirect_to=${encodeURIComponent(p)}`), true;
      return out(detailPage(ctx, c, '🔒 Esta lección forma parte del curso completo. Inscríbete para verla.'), 403), true;
    }
    if (m[3] && req.method === 'POST') {
      if (!isEnrolled(user, c.id)) return out('No autorizado', 403), true;
      const f = await h.readForm(req);
      if (f.done === '0') D.run('DELETE FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', user.id, l.id);
      else D.run('INSERT OR IGNORE INTO lesson_progress(user_id, lesson_id, completed_at) VALUES(?,?,?)', user.id, l.id, D.now());
      const lessons = lessonsOf(c.id); const next = lessons[lessons.findIndex((x) => x.id === l.id) + 1];
      return h.redirect(res, f.done !== '0' && next ? `/cursos/${c.slug}/leccion/${next.id}` : `/cursos/${c.slug}/leccion/${l.id}`), true;
    }
    return out(lessonPage(ctx, c, l)), true;
  }
  // Compra / inscripción
  if ((m = p.match(/^\/cursos\/([^/]+)\/comprar$/)) && req.method === 'POST') {
    const c = D.get("SELECT * FROM courses WHERE slug = ? AND status = 'publish'", decodeURIComponent(m[1]));
    if (!c) return out(T.render404(ctx).html, 404), true;
    if (!user) return h.redirect(res, `/registro?redirect=${encodeURIComponent('/cursos/' + c.slug)}`), true;
    if (isEnrolled(user, c.id)) return h.redirect(res, `/cursos/${c.slug}`), true;
    const f = await h.readForm(req);
    if (!c.price_cents) { enroll(user.id, c.id, 'free'); return h.redirect(res, `/cursos/${c.slug}`), true; }
    const provider = String(f.provider || '');
    if (!P.enabledProviders().includes(provider)) return out(detailPage(ctx, c, 'Ese método de pago no está disponible.'), 400), true;
    const id = Number(D.run('INSERT INTO orders(user_id, course_id, course_title, email, provider, amount_cents, currency, status, created) VALUES(?,?,?,?,?,?,?,?,?)',
      user.id, c.id, c.title, user.email || '', provider, c.price_cents, c.currency, 'pending', D.now()).lastInsertRowid);
    const order = D.get('SELECT * FROM orders WHERE id = ?', id);
    try {
      const r = await P.createCheckout(provider, order, baseUrl(req));
      D.run('UPDATE orders SET provider_ref = ? WHERE id = ?', r.ref, id);
      return h.redirect(res, r.url), true;
    } catch (e) {
      D.run("UPDATE orders SET status = 'failed', note = ? WHERE id = ?", String(e.message).slice(0, 300), id);
      console.error('[pago]', e.message);
      return out(detailPage(ctx, c, 'No se pudo iniciar el pago. Inténtalo de nuevo en unos minutos o elige otro método.'), 502), true;
    }
  }
  if (p === '/pago/demo') {
    const order = D.get("SELECT * FROM orders WHERE id = ? AND provider = 'demo'", Number(url.searchParams.get('order')));
    if (!order || !user || order.user_id !== user.id || !P.enabledProviders().includes('demo')) return out(T.render404(ctx).html, 404), true;
    if (req.method === 'POST') {
      const f = await h.readForm(req);
      if (f.action === 'pay') { fulfillOrder(order.id, 'Pago de prueba'); return h.redirect(res, `/pago/exito?order=${order.id}`), true; }
      D.run("UPDATE orders SET status = 'failed', note = 'Cancelado en la pasarela de prueba' WHERE id = ? AND status = 'pending'", order.id);
      return h.redirect(res, `/pago/cancelado?order=${order.id}`), true;
    }
    return out(messagePage(ctx, 'Pasarela de prueba', `<p class="kicker">Pasarela de prueba</p><h1>Confirmar pago</h1>
      <p class="cx-lead">Esto es una simulación: <b>no se realizará ningún cargo</b>. Sirve para probar el flujo de compra antes de conectar Stripe o Square.</p>
      <div class="cx-demo-sum"><span>${esc(order.course_title)}</span><b>${esc(money(order.amount_cents, order.currency))}</b></div>
      <form method="post"><button class="btn cx-full" name="action" value="pay">Simular pago correcto</button><button class="btn cx-full secondary" name="action" value="cancel">Cancelar</button></form>`)), true;
  }
  if (p === '/pago/exito' || p === '/pago/cancelado') {
    let order = D.get('SELECT * FROM orders WHERE id = ?', Number(url.searchParams.get('order')));
    if (!order || !user || order.user_id !== user.id) return out(T.render404(ctx).html, 404), true;
    const c = D.get('SELECT * FROM courses WHERE id = ?', order.course_id);
    if (p === '/pago/cancelado') {
      D.run("UPDATE orders SET status = 'failed', note = 'Cancelado por el comprador' WHERE id = ? AND status = 'pending'", order.id);
      return out(messagePage(ctx, 'Pago cancelado', `<h1>Pago cancelado</h1><p class="cx-lead">No se ha realizado ningún cargo.</p>${c ? `<a class="btn" href="/cursos/${esc(c.slug)}">Volver al curso</a>` : ''}`)), true;
    }
    if (order.status === 'pending' && (order.provider === 'stripe' || order.provider === 'square')) {
      try { if (await P.isPaid(order, Object.fromEntries(url.searchParams))) order = fulfillOrder(order.id, 'Verificado al volver de la pasarela'); }
      catch (e) { console.error('[pago] verificación', e.message); }
    }
    if (order.status === 'paid') return out(messagePage(ctx, '¡Pago completado!', `<div class="cx-ok">✓</div><h1>¡Ya tienes acceso!</h1><p class="cx-lead">Tu pago de ${esc(money(order.amount_cents, order.currency))} se ha completado. Te damos la bienvenida a <b>${esc(order.course_title)}</b>.</p>${c ? `<a class="btn cx-full" href="/cursos/${esc(c.slug)}">Empezar el curso</a>` : ''}<a class="cx-note" href="/mi-cuenta">Ver mis cursos</a>`)), true;
    if (order.status === 'failed') return out(messagePage(ctx, 'Pago no completado', `<h1>El pago no se completó</h1><p class="cx-lead">No se ha realizado ningún cargo. Puedes intentarlo de nuevo.</p>${c ? `<a class="btn" href="/cursos/${esc(c.slug)}">Volver al curso</a>` : ''}`)), true;
    return out(messagePage(ctx, 'Confirmando el pago', `<div class="spinner-lg"></div><h1>Estamos confirmando tu pago…</h1><p class="cx-lead">Esto suele tardar unos segundos. Esta página se actualizará sola.</p>`, 4)), true;
  }
  // Vuelta de la autorización con un clic (Stripe Connect / Square OAuth)
  if ((m = p.match(/^\/pagos\/conectar\/(stripe|square)\/vuelta$/)) && req.method === 'GET') {
    const prov = m[1];
    const back = (q) => h.redirect(res, `/admin#/settings/payments?${new URLSearchParams(q)}`);
    const qs = url.searchParams;
    const claims = S.verifyJwt(qs.get('state'));
    // En el servicio central: la autorización era para otra web; se le devuelve allí con un código de un solo uso
    if (claims && claims.typ === 'hub' && claims.prov === prov) return h.redirect(res, await H.callback(claims, qs, baseUrl(req))), true;
    if (!claims || claims.typ !== 'oauth' || claims.prov !== prov) return back({ error: 'La solicitud de conexión ha caducado o no es válida. Vuelve a intentarlo.' }), true;
    if (!user || String(user.id) !== claims.sub || !U.can(user, 'manage_payments')) return back({ error: 'Inicia sesión con la misma cuenta de administrador que empezó la conexión.' }), true;
    const used = D.run('INSERT OR IGNORE INTO webhook_events(provider, event_id, received) VALUES(?,?,?)', 'oauth-state', S.hashToken(qs.get('state')), D.now()).changes;
    if (!used) return back({ error: 'Este enlace de conexión ya se usó.' }), true;
    if (qs.get('error')) return back({ error: qs.get('error') === 'access_denied' ? 'Has cancelado la conexión.' : `${prov === 'stripe' ? 'Stripe' : 'Square'} respondió: ${qs.get('error_description') || qs.get('error')}` }), true;
    const code = qs.get('code'); const hubCode = qs.get('hub_code');
    if (!code && !hubCode) return back({ error: 'No se recibió la autorización.' }), true;
    try {
      if (hubCode) await P.hubConnect(prov, hubCode);
      else if (prov === 'stripe') await P.stripeConnect(code); else await P.squareConnect(code, `${baseUrl(req)}/pagos/conectar/square/vuelta`);
      return back({ connected: prov }), true;
    } catch (e) { console.error('[conectar]', prov, e.message); return back({ error: e.message }), true; }
  }
  // Registro de alumnos
  if (p === '/registro') {
    const redirectTo = safeRedirect(url.searchParams.get('redirect'), '/mi-cuenta');
    if (user) return h.redirect(res, redirectTo), true;
    if (req.method === 'POST') {
      const f = await h.readForm(req);
      const to = safeRedirect(f.redirect, '/mi-cuenta');
      if (f.website_hp) return h.redirect(res, '/'), true;
      const rl = S.rateLimit('register:' + ip, { max: 5, windowMs: 60 * 60 * 1000 });
      if (rl.blocked) return out(registerPage(ctx, { error: 'Demasiados registros desde tu conexión. Inténtalo más tarde.', values: f, redirectTo: to }), 429), true;
      const name = String(f.name || '').trim().slice(0, 80);
      const email = String(f.email || '').trim().toLowerCase().slice(0, 120);
      const pass = String(f.password || '');
      const err = !name ? 'Escribe tu nombre.' : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? 'Escribe un correo electrónico válido.' : pass.length < 8 ? 'La contraseña debe tener al menos 8 caracteres.'
        : D.get('SELECT 1 FROM users WHERE lower(email) = ?', email) ? 'Ya existe una cuenta con ese correo. Accede con tu contraseña.' : '';
      if (err) return out(registerPage(ctx, { error: err, values: { name, email }, redirectTo: to }), 400), true;
      rl.hit();
      let login = email.split('@')[0].replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40) || 'alumno';
      if (login.length < 3) login += '_' + S.randomToken(3).replace(/[^a-z0-9]/gi, '').slice(0, 4);
      let base = login, i = 2;
      while (D.get('SELECT 1 FROM users WHERE lower(login) = lower(?)', login)) login = `${base}${i++}`;
      const uid = Number(D.run('INSERT INTO users(login, email, display_name, pass_hash, role, created) VALUES(?,?,?,?,?,?)', login, email, name, D.hashPassword(pass), 'subscriber', D.now()).lastInsertRowid);
      return h.redirect(res, to, { 'Set-Cookie': h.startSession(req, uid, true) }), true;
    }
    return out(registerPage(ctx, { redirectTo })), true;
  }
  if (p === '/mi-cuenta') {
    if (!user) return h.redirect(res, '/login?redirect_to=/mi-cuenta'), true;
    return out(accountPage(ctx)), true;
  }
  return false;
}

// ---------- webhooks ----------
// viaHub: aviso reenviado por el servicio central Teducas Connect (/webhooks/hub/…), firmado con el token de esta web
async function handleWebhook(req, res, provider, h, viaHub = false) {
  const rawBody = (await h.readBody(req, 1e6)).toString('utf8');
  const notificationUrl = process.env.SQUARE_WEBHOOK_URL || `${baseUrl(req)}/webhooks/square`;
  // En el servicio central, los avisos de cuentas conectadas por otras webs se les reenvían
  if (!viaHub) await H.forward(provider, rawBody, req.headers, notificationUrl).catch((e) => console.error('[teducas-connect] reenvío', e.message));
  let ev;
  try {
    if (viaHub && !P.hubSignatureOk(provider, rawBody, req.headers['x-teducas-signature'])) return h.json(res, { error: 'Firma de Teducas Connect no válida' }, 400);
    ev = provider === 'stripe' ? P.parseStripeEvent(rawBody, req.headers['stripe-signature'], viaHub)
      : P.parseSquareEvent(rawBody, req.headers['x-square-hmacsha256-signature'], notificationUrl, viaHub);
  } catch (e) { return h.json(res, { error: e.message }, e.status || 400); }
  // Evitar procesar el mismo evento dos veces (reintentos de la pasarela)
  const fresh = D.run('INSERT OR IGNORE INTO webhook_events(provider, event_id, received) VALUES(?,?,?)', provider, String(ev.eventId || ''), D.now()).changes;
  if (!fresh) return h.json(res, { ok: true, duplicate: true });
  if (ev.action === 'disconnected') { P.markDisconnected(provider); return h.json(res, { ok: true }); }
  const order = provider === 'stripe' ? D.get("SELECT * FROM orders WHERE id = ? AND provider = 'stripe'", ev.orderId)
    : D.get("SELECT * FROM orders WHERE provider = 'square' AND provider_ref = ?", String(ev.squareOrderId || ''));
  if (order && ev.action === 'paid') {
    const expected = P.ZERO_DECIMAL.has(order.currency) ? Math.round(order.amount_cents / 100) : order.amount_cents;
    if (provider === 'stripe' && ev.ref && order.provider_ref && ev.ref !== order.provider_ref) return h.json(res, { error: 'Sesión no coincide' }, 400);
    if (ev.amount != null && Number(ev.amount) !== expected) { D.run("UPDATE orders SET note = 'Importe no coincide en el webhook' WHERE id = ?", order.id); return h.json(res, { error: 'Importe no coincide' }, 400); }
    fulfillOrder(order.id, `Confirmado por webhook de ${provider}`);
  } else if (order && ev.action === 'failed') {
    D.run("UPDATE orders SET status = 'failed', note = ? WHERE id = ? AND status = 'pending'", `Fallido según ${provider}`, order.id);
  }
  return h.json(res, { ok: true });
}

module.exports = { registerApi, handle, handleWebhook, fulfillOrder, enroll, progress, money,
  lessonsOf, isEnrolled, canManage, canAccessLesson, courseOut, fmtDuration, LEVELS, baseUrl };
