'use strict';
// Conexión con un clic (Stripe Connect y Square OAuth) contra el simulador local de pasarelas.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { startServer, client, strongPassword } = require('./helpers');
const { start: startSim } = require('../scripts/pasarelas-simuladas');

const SP = 20000 + Math.floor(Math.random() * 2000);
const FP = SP + 3000;
const PLAT_SECRET = 'sk_test_plat_' + crypto.randomBytes(6).toString('hex');
const PLAT_WHSEC = 'whsec_plat_' + crypto.randomBytes(6).toString('hex');
let sim, srv, admin, course;
const site = `http://127.0.0.1:${SP}`;
const db = () => new DatabaseSync(srv.dbPath);

before(async () => {
  sim = await startSim({ port: FP, site, stripeSecret: PLAT_SECRET, stripeWebhookSecret: PLAT_WHSEC });
  const S = `http://localhost:${FP}`;
  srv = await startServer({ PORT: String(SP), STRIPE_API_BASE: S, STRIPE_CONNECT_BASE: S, SQUARE_API_BASE: S, STRIPE_CONNECT_CLIENT_ID: 'ca_test_teducas',
    STRIPE_PLATFORM_SECRET_KEY: PLAT_SECRET, STRIPE_PLATFORM_WEBHOOK_SECRET: PLAT_WHSEC, STRIPE_APPLICATION_FEE_PERCENT: '10', SQUARE_APP_ID: 'sq0idp-test', SQUARE_APP_SECRET: 'sq0csp-test' });
  admin = client(srv.base);
  await admin.req('POST', '/install', { form: { blogname: 'Conexión', login: 'admin', password: strongPassword(), email: 'admin@example.test' } });
  course = (await admin.api('POST', '/api/courses', { title: 'Curso conectado', price: 50, currency: 'USD', status: 'publish' })).data;
  await admin.api('POST', `/api/courses/${course.id}/lessons`, { title: 'Lección 1', content: '<p>Contenido privado</p>' });
});
after(async () => { srv && srv.stop(); sim && await sim.close(); });

const errOf = (r) => new URLSearchParams(r.headers.get('location').split('?')[1]).get('error') || '';
// Sigue el flujo: botón «Conectar» → pantalla de autorización → vuelta al sitio
async function authorize(provider, who = admin) {
  const start = await admin.api('POST', `/api/payments/connect/${provider}/start`);
  assert.equal(start.status, 200);
  const authUrl = new URL(start.data.url);
  const pageRes = await fetch(authUrl); assert.equal(pageRes.status, 200);
  const okPath = provider === 'stripe' ? '/oauth/authorize/ok' : '/oauth2/authorize/ok';
  const approve = await fetch(`${authUrl.origin}${okPath}?${new URLSearchParams({ redirect_uri: authUrl.searchParams.get('redirect_uri') || '', state: authUrl.searchParams.get('state') })}`, { redirect: 'manual' });
  const callback = new URL(approve.headers.get('location'));
  const r = await who.req('GET', callback.pathname + callback.search);
  return { authUrl, callback, r };
}

test('el panel indica que la conexión con un clic está disponible', async () => {
  const s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.platform.stripe_ready, true); assert.equal(s.platform.square_ready, true);
  assert.equal(s.stripe.connect, null); assert.equal(s.square.oauth, null);
});

test('Stripe: un clic conecta la cuenta y no se puede reutilizar ni falsificar la vuelta', async () => {
  const { authUrl, callback, r } = await authorize('stripe');
  assert.equal(authUrl.searchParams.get('client_id'), 'ca_test_teducas');
  assert.equal(authUrl.searchParams.get('redirect_uri'), `${site}/pagos/conectar/stripe/vuelta`);
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/admin#/settings/payments?connected=stripe');
  const s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.stripe.connect.account_id, 'acct_1SIMULADO'); assert.equal(s.stripe.connect.name, 'Academia Demo (simulada)');
  assert.ok(s.providers.includes('stripe'));
  // Reutilizar la misma vuelta
  const again = await admin.req('GET', callback.pathname + callback.search);
  assert.match(errOf(again), /ya se usó/);
  // "state" falsificado
  const forged = await admin.req('GET', `/pagos/conectar/stripe/vuelta?code=x&state=${encodeURIComponent('a.b.c')}`);
  assert.match(errOf(forged), /caducado o no es válida/);
  // Iniciar como admin pero volver con otra cuenta
  const student = client(srv.base);
  await student.req('POST', '/registro', { form: { name: 'Intruso', email: 'intruso@example.test', password: strongPassword() } });
  const other = await authorize('stripe', student);
  assert.match(errOf(other.r), /misma cuenta de administrador/);
  // Un alumno no puede iniciar la conexión
  assert.equal((await student.api('POST', '/api/payments/connect/stripe/start')).status, 403);
});

test('Stripe Connect: la compra se crea en la cuenta conectada y Teducas no cobra comisión', async () => {
  const st = client(srv.base);
  await st.req('POST', '/registro', { form: { name: 'Ana', email: 'ana-connect@example.test', password: strongPassword() } });
  const buy = await st.req('POST', `/cursos/${course.slug}/comprar`, { form: { provider: 'stripe' } });
  assert.equal(buy.status, 302);
  const checkout = new URL(buy.headers.get('location'));
  assert.match(checkout.pathname, /^\/c\/stripe\/cs_test_sim/);
  const call = sim.log.filter((l) => l.path === '/v1/checkout/sessions').at(-1);
  assert.equal(call.headers['stripe-account'], 'acct_1SIMULADO');
  assert.equal(call.headers.authorization, `Bearer ${PLAT_SECRET}`);
  // Aunque alguien defina STRIPE_APPLICATION_FEE_PERCENT, no se envía ninguna comisión de plataforma
  assert.equal(new URLSearchParams(call.body).get('payment_intent_data[application_fee_amount]'), null);
  assert.doesNotMatch(call.body, /application_fee/);
  assert.equal(new URLSearchParams(call.body).get('line_items[0][price_data][unit_amount]'), '5000');
  const pay = await fetch(`${checkout.origin}${checkout.pathname}/pay`, { method: 'POST', redirect: 'manual' });
  const back = new URL(pay.headers.get('location'));
  const ok = await st.req('GET', back.pathname + back.search);
  assert.match(ok.text, /Ya tienes acceso/);
});

test('el webhook de plataforma ignora eventos de otras cuentas conectadas', async () => {
  const d = db();
  const uid = d.prepare("SELECT id FROM users WHERE email = 'intruso@example.test'").get().id;
  const oid = Number(d.prepare("INSERT INTO orders(user_id, course_id, course_title, email, provider, provider_ref, amount_cents, currency, status, created) VALUES(?,?,?,?,?,?,?,?,'pending',?)")
    .run(uid, course.id, course.title, 'x', 'stripe', 'cs_otro', 5000, 'USD', new Date().toISOString()).lastInsertRowid);
  d.close();
  const body = JSON.stringify({ id: 'evt_otra_cuenta', type: 'checkout.session.completed', account: 'acct_DE_OTRO', data: { object: { id: 'cs_otro', payment_status: 'paid', amount_total: 5000, metadata: { order_id: String(oid) } } } });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', PLAT_WHSEC).update(`${t}.${body}`).digest('hex');
  assert.equal((await client(srv.base).req('POST', '/webhooks/stripe', { body, headers: { 'Stripe-Signature': `t=${t},v1=${sig}` } })).status, 200);
  const d2 = db(); assert.equal(d2.prepare('SELECT status FROM orders WHERE id = ?').get(oid).status, 'pending'); d2.close();
});

test('Square: un clic conecta, detecta las ubicaciones y permite elegir otra', async () => {
  const { authUrl, r } = await authorize('square');
  assert.equal(authUrl.searchParams.get('client_id'), 'sq0idp-test');
  assert.match(authUrl.searchParams.get('scope'), /PAYMENTS_WRITE/);
  assert.equal(r.headers.get('location'), '/admin#/settings/payments?connected=square');
  let s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.square.oauth.location_id, 'LSIM1'); assert.equal(s.square.oauth.locations.length, 2);
  assert.ok(s.providers.includes('square'));
  s = (await admin.api('PUT', '/api/payments/settings', { square: { oauth_location_id: 'LSIM2' } })).data;
  assert.equal(s.square.oauth.location_id, 'LSIM2');
  // Los tokens de Square se guardan cifrados
  const d = db(); const raw = d.prepare("SELECT value FROM options WHERE key = 'payments'").get().value; d.close();
  assert.doesNotMatch(raw, /EAAAsim/); assert.doesNotMatch(raw, /sim_refresh_/);
});

test('Square: el token caducado se renueva solo y la compra funciona', async () => {
  const d = db();
  const row = d.prepare("SELECT value FROM options WHERE key = 'payments'").get();
  const v = JSON.parse(row.value); v.square.oauth.expires_at = new Date(Date.now() - 1000).toISOString();
  d.prepare("UPDATE options SET value = ? WHERE key = 'payments'").run(JSON.stringify(v)); d.close();
  const st = client(srv.base);
  await st.req('POST', '/registro', { form: { name: 'Luis', email: 'luis-square@example.test', password: strongPassword() } });
  const buy = await st.req('POST', `/cursos/${course.slug}/comprar`, { form: { provider: 'square' } });
  assert.equal(buy.status, 302);
  assert.ok(sim.log.some((l) => l.path === '/oauth2/token' && JSON.parse(l.body).grant_type === 'refresh_token'), 'se pidió un token nuevo');
  const link = sim.log.filter((l) => l.path === '/v2/online-checkout/payment-links').at(-1);
  assert.equal(JSON.parse(link.body).order.location_id, 'LSIM2');
  const checkout = new URL(buy.headers.get('location'));
  const pay = await fetch(`${checkout.origin}${checkout.pathname}/pay`, { method: 'POST', redirect: 'manual' });
  const back = new URL(pay.headers.get('location'));
  assert.match((await st.req('GET', back.pathname + back.search)).text, /Ya tienes acceso/);
});

test('desconectar revoca el acceso en las pasarelas y deja de ofrecerlas', async () => {
  for (const p of ['stripe', 'square']) assert.equal((await admin.api('POST', `/api/payments/connect/${p}/disconnect`)).status, 200);
  const s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.stripe.connect, null); assert.equal(s.square.oauth, null);
  assert.deepEqual(s.providers, ['demo']);
  assert.ok(sim.log.some((l) => l.path === '/oauth/deauthorize'));
  assert.ok(sim.log.some((l) => l.path === '/oauth2/revoke'));
});
