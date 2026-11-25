'use strict';
// Validaciones automáticas: seguridad, autenticación con tokens, permisos, cursos y pagos (Stripe/Square/prueba).
// Ejecutar con:  npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { startServer, client, strongPassword } = require('./helpers');

let srv, admin, ADMIN_PW;
const db = () => new DatabaseSync(srv.dbPath);

before(async () => {
  srv = await startServer();
  admin = client(srv.base);
  ADMIN_PW = strongPassword();
  const r = await admin.req('POST', '/install', { form: { blogname: 'Prueba', login: 'admin', password: ADMIN_PW, email: 'admin@example.test' } });
  assert.equal(r.status, 302, 'la instalación redirige al panel');
});
after(() => srv && srv.stop());

// ---------------- Comunicación y cabeceras ----------------
test('cabeceras de seguridad en las páginas públicas', async () => {
  const r = await client(srv.base).req('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(r.headers.get('content-security-policy'), /object-src 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
});
test('compresión de recursos estáticos y ETag', async () => {
  const res = await fetch(srv.base + '/assets/admin.css', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(res.headers.get('content-encoding'), 'gzip');
  const etag = res.headers.get('etag'); assert.ok(etag);
  const again = await fetch(srv.base + '/assets/admin.css', { headers: { 'If-None-Match': etag } });
  assert.equal(again.status, 304);
});
test('no se puede salir de la carpeta pública (path traversal)', async () => {
  for (const p of ['/assets/../server.js', '/assets/%2e%2e/server.js', '/uploads/..%2f..%2fserver.js']) {
    const r = await fetch(srv.base + p);
    assert.notEqual(r.status, 200, p);
    assert.doesNotMatch(await r.text(), /createServer/, p);
  }
});

// ---------------- Sesiones y CSRF ----------------
test('la API exige sesión y cabecera anti-CSRF', async () => {
  const anon = client(srv.base);
  assert.equal((await anon.req('GET', '/api/me')).status, 401);
  const noHeader = await admin.req('POST', '/api/posts', { body: { title: 'x' } });
  assert.equal(noHeader.status, 403, 'sin X-Prensa una petición con cookie se rechaza');
  const ok = await admin.api('POST', '/api/posts', { title: 'Con cabecera', status: 'draft' });
  assert.equal(ok.status, 200);
});
test('la cookie de sesión es HttpOnly y SameSite, y en la base de datos solo se guarda su hash', async () => {
  const c = client(srv.base);
  const r = await c.req('POST', '/login', { form: { log: 'admin', pwd: ADMIN_PW } });
  const raw = r.headers.get('set-cookie');
  assert.match(raw, /HttpOnly/); assert.match(raw, /SameSite=Lax/);
  const token = Object.values(c.jar)[0];
  const d = db(); const rows = d.prepare('SELECT token FROM sessions').all(); d.close();
  assert.ok(rows.length > 0);
  assert.ok(rows.every((x) => x.token !== token), 'el token en claro no aparece en la base de datos');
  assert.ok(rows.some((x) => x.token === crypto.createHash('sha256').update(token).digest('hex')));
});
test('bloqueo por fuerza bruta tras 5 intentos fallidos', async () => {
  const c = client(srv.base);
  for (let i = 0; i < 5; i++) assert.equal((await c.req('POST', '/login', { form: { log: 'victima', pwd: 'mala' + i } })).status, 401);
  assert.equal((await c.req('POST', '/login', { form: { log: 'victima', pwd: 'otra' } })).status, 429);
});

// ---------------- Tokens (JWT + refresco) ----------------
test('autenticación con tokens: emisión, uso, rotación, reutilización y revocación', async () => {
  const c = client(srv.base);
  assert.equal((await c.req('POST', '/api/auth/token', { body: { username: 'admin', password: 'incorrecta' } })).status, 401);
  const t = await c.req('POST', '/api/auth/token', { body: { username: 'admin', password: ADMIN_PW } });
  assert.equal(t.status, 200);
  assert.equal(t.data.token_type, 'Bearer'); assert.equal(t.data.expires_in, 900);
  const me = await c.req('GET', '/api/me', { auth: t.data.access_token });
  assert.equal(me.status, 200); assert.equal(me.data.login, 'admin');
  // Con Bearer no hace falta la cabecera anti-CSRF (no hay cookies)
  assert.equal((await c.req('POST', '/api/posts', { auth: t.data.access_token, body: { title: 'Desde la API', status: 'draft' } })).status, 200);
  // Token manipulado
  const [h, p, s] = t.data.access_token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), sub: '999' })).toString('base64url');
  assert.equal((await c.req('GET', '/api/me', { auth: `${h}.${forged}.${s}` })).status, 401);
  // alg "none"
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  assert.equal((await c.req('GET', '/api/me', { auth: `${none}.${p}.` })).status, 401);
  // Rotación del token de refresco
  const r1 = await c.req('POST', '/api/auth/refresh', { body: { refresh_token: t.data.refresh_token } });
  assert.equal(r1.status, 200); assert.notEqual(r1.data.refresh_token, t.data.refresh_token);
  // Reutilizar el token antiguo revoca toda la familia
  assert.equal((await c.req('POST', '/api/auth/refresh', { body: { refresh_token: t.data.refresh_token } })).status, 401);
  assert.equal((await c.req('POST', '/api/auth/refresh', { body: { refresh_token: r1.data.refresh_token } })).status, 401, 'la familia queda revocada');
  // Revocación explícita
  const t2 = await c.req('POST', '/api/auth/token', { body: { username: 'admin', password: ADMIN_PW } });
  assert.equal((await c.req('POST', '/api/auth/revoke', { body: { refresh_token: t2.data.refresh_token } })).status, 200);
  assert.equal((await c.req('POST', '/api/auth/refresh', { body: { refresh_token: t2.data.refresh_token } })).status, 401);
  // Los refresh tokens se guardan con hash
  const d = db(); const leak = d.prepare('SELECT 1 FROM refresh_tokens WHERE token_hash = ?').get(t2.data.refresh_token); d.close();
  assert.equal(leak, undefined);
});

// ---------------- XSS y permisos ----------------
test('los comentarios y el contenido de colaboradores se limpian (XSS)', async () => {
  const anon = client(srv.base);
  await anon.req('POST', '/bienvenido-a-teducas/comment', { form: { comment: '<script>alert(1)</script><img src=x onerror=alert(2)>', author: 'Atacante', email: 'a@example.test' } });
  const pend = await admin.api('GET', '/api/comments?status=pending');
  const cm = pend.data.items.find((x) => x.author_name === 'Atacante');
  await admin.api('PUT', '/api/comments/' + cm.id, { status: 'approved' });
  const page = await anon.req('GET', '/bienvenido-a-teducas');
  assert.doesNotMatch(page.text, /<script>alert\(1\)/); assert.doesNotMatch(page.text, /<img src=x onerror/);
  assert.match(page.text, /&lt;script&gt;alert\(1\)/);
  // Colaborador intenta guardar HTML peligroso
  const pw = strongPassword();
  assert.equal((await admin.api('POST', '/api/users', { login: 'colab', email: 'colab@example.test', password: pw, role: 'contributor' })).status, 200);
  const tok = (await anon.req('POST', '/api/auth/token', { body: { username: 'colab', password: pw } })).data.access_token;
  const post = await anon.req('POST', '/api/posts', { auth: tok, body: { title: 'XSS', content: '<p onclick="steal()">hola</p><script>x()</script><a href="javascript:alert(1)">l</a>', status: 'publish' } });
  assert.equal(post.status, 200);
  assert.equal(post.data.status, 'pending', 'un colaborador no puede publicar directamente');
  assert.doesNotMatch(post.data.content, /<script|onclick|javascript:/i);
});
test('un alumno no accede a la gestión ni a los ajustes de pago', async () => {
  const s = client(srv.base);
  await s.req('POST', '/registro', { form: { name: 'Alumno Permisos', email: 'permisos@example.test', password: strongPassword() } });
  assert.equal((await s.api('GET', '/api/posts')).status, 403);
  assert.equal((await s.api('GET', '/api/payments/settings')).status, 403);
  assert.equal((await s.api('GET', '/api/courses')).status, 403);
  assert.equal((await s.api('PUT', '/api/options', { blogname: 'hackeado' })).status, 403);
});

// ---------------- Cursos y compra ----------------
let course, student;
test('crear un curso con lecciones y control de acceso', async () => {
  const c = await admin.api('POST', '/api/courses', { title: 'Curso de prueba', subtitle: 'Sub', description: '<p>Desc</p>', price: 19.99, currency: 'USD', status: 'publish' });
  assert.equal(c.status, 200); course = c.data;
  assert.equal(course.price_cents, 1999);
  const l1 = await admin.api('POST', `/api/courses/${course.id}/lessons`, { title: 'Bienvenida', is_preview: true, video_url: 'https://youtu.be/dQw4w9WgXcQ' });
  const l2 = await admin.api('POST', `/api/courses/${course.id}/lessons`, { title: 'Lección privada', content: '<p>Secreto</p>' });
  assert.equal(l1.status, 200); assert.equal(l2.status, 200);
  assert.equal((await admin.api('POST', `/api/courses/${course.id}/lessons`, { title: 'Mala', video_url: 'javascript:alert(1)' })).status, 400);
  course.l1 = l1.data.id; course.l2 = l2.data.id;
  assert.equal((await admin.api('POST', '/api/courses', { title: 'Barato', price: 0.1 })).status, 400, 'precio por debajo del mínimo');

  student = client(srv.base);
  const reg = await student.req('POST', '/registro', { form: { name: 'Ana Alumna', email: 'ana@example.test', password: strongPassword(), redirect: `/cursos/${course.slug}` } });
  assert.equal(reg.status, 302); assert.equal(reg.headers.get('location'), `/cursos/${course.slug}`);
  assert.equal((await student.req('GET', `/cursos/${course.slug}`)).status, 200);
  assert.equal((await student.req('GET', `/cursos/${course.slug}/leccion/${course.l1}`)).status, 200, 'la vista previa es pública');
  const locked = await student.req('GET', `/cursos/${course.slug}/leccion/${course.l2}`);
  assert.equal(locked.status, 403); assert.doesNotMatch(locked.text, /Secreto/);
});
test('compra con la pasarela de prueba: pedido → pago → matrícula → progreso', async () => {
  const buy = await student.req('POST', `/cursos/${course.slug}/comprar`, { form: { provider: 'demo' } });
  assert.equal(buy.status, 302);
  const loc = buy.headers.get('location'); assert.match(loc, /\/pago\/demo\?order=\d+/);
  const order = Number(new URL(loc).searchParams.get('order'));
  // Otro usuario no puede pagar ni ver el pedido ajeno
  assert.equal((await client(srv.base).req('POST', `/pago/demo?order=${order}`, { form: { action: 'pay' } })).status, 404);
  const pay = await student.req('POST', `/pago/demo?order=${order}`, { form: { action: 'pay' } });
  assert.equal(pay.status, 302);
  const ok = await student.req('GET', `/pago/exito?order=${order}`);
  assert.match(ok.text, /Ya tienes acceso/);
  const lesson = await student.req('GET', `/cursos/${course.slug}/leccion/${course.l2}`);
  assert.equal(lesson.status, 200); assert.match(lesson.text, /Secreto/);
  assert.equal((await student.req('POST', `/cursos/${course.slug}/leccion/${course.l2}/completar`, { form: { done: '1' } })).status, 302);
  const mine = await student.api('GET', '/api/my/courses');
  assert.equal(mine.data[0].progress.done, 1);
  const orders = await admin.api('GET', '/api/orders?status=paid');
  assert.ok(orders.data.items.some((o) => o.id === order && o.amount_cents === 1999));
});

// ---------------- Webhooks de Stripe y Square ----------------
const STRIPE_WHSEC = 'whsec_' + crypto.randomBytes(16).toString('hex');
const SQUARE_KEY = crypto.randomBytes(16).toString('hex');
function insertOrder(provider, ref, amount = 1999) {
  const d = db();
  const uid = d.prepare("SELECT id FROM users WHERE email = 'permisos@example.test'").get().id;
  const id = Number(d.prepare("INSERT INTO orders(user_id, course_id, course_title, email, provider, provider_ref, amount_cents, currency, status, created) VALUES(?,?,?,?,?,?,?,?,'pending',?)")
    .run(uid, course.id, course.title, 'permisos@example.test', provider, ref, amount, 'USD', new Date().toISOString()).lastInsertRowid);
  d.close();
  return { id, uid };
}
const orderStatus = (id) => { const d = db(); const r = d.prepare('SELECT status FROM orders WHERE id = ?').get(id); d.close(); return r.status; };
const enrolled = (uid) => { const d = db(); const r = d.prepare('SELECT 1 x FROM enrollments WHERE user_id = ? AND course_id = ?').get(uid, course.id); d.close(); return !!r; };

test('los secretos de las pasarelas se guardan cifrados y no se devuelven', async () => {
  const sk = 'sk_test_' + crypto.randomBytes(12).toString('hex');
  const r = await admin.api('PUT', '/api/payments/settings', { currency: 'USD', stripe: { enabled: true, secret_key: sk, webhook_secret: STRIPE_WHSEC }, square: { enabled: true, environment: 'sandbox', location_id: 'LTEST', access_token: 'EAAAtest' + crypto.randomBytes(8).toString('hex'), webhook_signature_key: SQUARE_KEY } });
  assert.equal(r.status, 200);
  assert.equal(r.data.stripe.secret_key, ''); assert.equal(r.data.stripe.secret_key_set, true);
  assert.doesNotMatch(r.text, new RegExp(sk));
  const d = db(); const raw = d.prepare("SELECT value FROM options WHERE key = 'payments'").get().value; d.close();
  assert.doesNotMatch(raw, new RegExp(sk)); assert.doesNotMatch(raw, new RegExp(STRIPE_WHSEC)); assert.match(raw, /enc:v1:/);
  assert.equal((await admin.api('PUT', '/api/payments/settings', { stripe: { enabled: true, secret_key: 'clave-mala' } })).status, 400);
});
test('webhook de Stripe: firma válida confirma el pago; firma falsa, importe distinto y duplicados se rechazan', async () => {
  const { id, uid } = insertOrder('stripe', 'cs_test_abc');
  const event = (evId, amount = 1999) => JSON.stringify({ id: evId, type: 'checkout.session.completed', data: { object: { id: 'cs_test_abc', payment_status: 'paid', amount_total: amount, metadata: { order_id: String(id) }, client_reference_id: String(id) } } });
  const sign = (body, secret = STRIPE_WHSEC, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
  const c = client(srv.base);
  const bad = event('evt_bad');
  assert.equal((await c.req('POST', '/webhooks/stripe', { body: bad, headers: { 'Stripe-Signature': sign(bad, 'whsec_otro') } })).status, 400);
  const old = event('evt_old');
  assert.equal((await c.req('POST', '/webhooks/stripe', { body: old, headers: { 'Stripe-Signature': sign(old, STRIPE_WHSEC, Math.floor(Date.now() / 1000) - 3600) } })).status, 400, 'firma caducada (repetición)');
  const wrongAmount = event('evt_amount', 1);
  assert.equal((await c.req('POST', '/webhooks/stripe', { body: wrongAmount, headers: { 'Stripe-Signature': sign(wrongAmount) } })).status, 400);
  assert.equal(orderStatus(id), 'pending');
  const good = event('evt_good');
  assert.equal((await c.req('POST', '/webhooks/stripe', { body: good, headers: { 'Stripe-Signature': sign(good) } })).status, 200);
  assert.equal(orderStatus(id), 'paid'); assert.ok(enrolled(uid));
  const dup = await c.req('POST', '/webhooks/stripe', { body: good, headers: { 'Stripe-Signature': sign(good) } });
  assert.equal(dup.data.duplicate, true);
});
test('webhook de Square: firma HMAC válida confirma el pago y la falsa se rechaza', async () => {
  const d0 = db(); d0.prepare("DELETE FROM enrollments WHERE user_id = (SELECT id FROM users WHERE email = 'permisos@example.test')").run(); d0.close();
  const { id, uid } = insertOrder('square', 'sq_order_1');
  const body = JSON.stringify({ event_id: 'sq-evt-1', type: 'payment.updated', data: { object: { payment: { status: 'COMPLETED', order_id: 'sq_order_1', amount_money: { amount: 1999, currency: 'USD' } } } } });
  const url = `${srv.base}/webhooks/square`;
  const sig = (key) => crypto.createHmac('sha256', key).update(url + body).digest('base64');
  const c = client(srv.base);
  assert.equal((await c.req('POST', '/webhooks/square', { body, headers: { 'x-square-hmacsha256-signature': sig('otra') } })).status, 400);
  assert.equal(orderStatus(id), 'pending');
  assert.equal((await c.req('POST', '/webhooks/square', { body, headers: { 'x-square-hmacsha256-signature': sig(SQUARE_KEY) } })).status, 200);
  assert.equal(orderStatus(id), 'paid'); assert.ok(enrolled(uid));
});
test('la página del curso solo ofrece las pasarelas activas', async () => {
  const page = await student.req('GET', `/cursos/${course.slug}`);
  assert.match(page.text, /Continuar el curso|Empezar el curso/, 'el alumno inscrito ve el acceso al curso');
  const fresh = client(srv.base);
  await fresh.req('POST', '/registro', { form: { name: 'Nuevo', email: 'nuevo@example.test', password: strongPassword() } });
  const p2 = await fresh.req('GET', `/cursos/${course.slug}`);
  assert.match(p2.text, /value="stripe"/); assert.match(p2.text, /value="square"/); assert.match(p2.text, /value="demo"/);
});
