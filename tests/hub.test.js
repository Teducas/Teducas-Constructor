'use strict';
// Conexión con un clic a través del servicio central «Teducas Connect»: la web del cliente no tiene ninguna clave de plataforma.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { startServer, client, strongPassword } = require('./helpers');
const { start: startSim } = require('../scripts/pasarelas-simuladas');

const HP = 22500 + Math.floor(Math.random() * 1000);
const CP = HP + 1100;
const FP = HP + 2200;
const PLAT_SECRET = 'sk_test_plat_' + crypto.randomBytes(6).toString('hex');
const PLAT_WHSEC = 'whsec_plat_' + crypto.randomBytes(6).toString('hex');
const hubBase = `http://127.0.0.1:${HP}`;
let sim, hub, site, admin, course;
const siteDb = () => new DatabaseSync(site.dbPath);
const NO_PLATFORM = { STRIPE_CONNECT_CLIENT_ID: '', STRIPE_PLATFORM_SECRET_KEY: '', STRIPE_PLATFORM_WEBHOOK_SECRET: '', SQUARE_APP_ID: '', SQUARE_APP_SECRET: '' };

before(async () => {
  sim = await startSim({ port: FP, site: hubBase, stripeSecret: PLAT_SECRET, stripeWebhookSecret: PLAT_WHSEC });
  const S = `http://localhost:${FP}`;
  hub = await startServer({ PORT: String(HP), STRIPE_API_BASE: S, STRIPE_CONNECT_BASE: S, SQUARE_API_BASE: S, STRIPE_CONNECT_CLIENT_ID: 'ca_test_teducas',
    STRIPE_PLATFORM_SECRET_KEY: PLAT_SECRET, STRIPE_PLATFORM_WEBHOOK_SECRET: PLAT_WHSEC, SQUARE_APP_ID: 'sq0idp-test', SQUARE_APP_SECRET: 'sq0csp-test' });
  await client(hub.base).req('POST', '/install', { form: { blogname: 'Teducas Connect', login: 'admin', password: strongPassword(), email: 'hub@example.test' } });
  site = await startServer({ PORT: String(CP), SQUARE_API_BASE: S, TEDUCAS_CONNECT_URL: hubBase, ...NO_PLATFORM });
  admin = client(site.base);
  await admin.req('POST', '/install', { form: { blogname: 'Academia cliente', login: 'admin', password: strongPassword(), email: 'admin@example.test' } });
  course = (await admin.api('POST', '/api/courses', { title: 'Curso vía Connect', price: 40, currency: 'USD', status: 'publish' })).data;
  await admin.api('POST', `/api/courses/${course.id}/lessons`, { title: 'Lección 1', content: '<p>Contenido privado</p>' });
});
after(async () => { site && site.stop(); hub && hub.stop(); sim && await sim.close(); });

// Clic en «Conectar» → servicio central → pantalla de Stripe/Square → servicio central → vuelta a la web (sin seguir la última)
async function toSiteReturn(provider) {
  const start = await admin.api('POST', `/api/payments/connect/${provider}/start`);
  assert.equal(start.status, 200);
  const hubStart = new URL(start.data.url);
  assert.equal(hubStart.origin, hubBase); assert.equal(hubStart.pathname, `/connect/${provider}/start`);
  const toProvider = await fetch(hubStart, { redirect: 'manual' });
  assert.equal(toProvider.status, 302);
  const authUrl = new URL(toProvider.headers.get('location'));
  if (provider === 'stripe') assert.equal(authUrl.searchParams.get('redirect_uri'), `${hubBase}/pagos/conectar/stripe/vuelta`);
  const okPath = provider === 'stripe' ? '/oauth/authorize/ok' : '/oauth2/authorize/ok';
  const approve = await fetch(`${authUrl.origin}${okPath}?${new URLSearchParams({ redirect_uri: authUrl.searchParams.get('redirect_uri') || '', state: authUrl.searchParams.get('state') })}`, { redirect: 'manual' });
  const hubBack = await fetch(approve.headers.get('location'), { redirect: 'manual' });
  const siteBack = new URL(hubBack.headers.get('location'));
  assert.equal(siteBack.origin, site.base); assert.equal(siteBack.pathname, `/pagos/conectar/${provider}/vuelta`);
  assert.ok(siteBack.searchParams.get('hub_code'));
  return siteBack;
}

test('la web sin claves ofrece el clic y conecta Stripe a través de Teducas Connect', async () => {
  let s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.platform.stripe_ready, true); assert.equal(s.platform.via_hub, true);
  const back = await toSiteReturn('stripe');
  const r = await admin.req('GET', back.pathname + back.search);
  assert.equal(r.headers.get('location'), '/admin#/settings/payments?connected=stripe');
  s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.stripe.connect.account_id, 'acct_1SIMULADO'); assert.equal(s.stripe.connect.name, 'Academia Demo (simulada)');
  assert.ok(s.providers.includes('stripe'));
  // La web nunca recibe la clave de plataforma; su token se guarda cifrado
  const d = siteDb(); const raw = d.prepare("SELECT value FROM options WHERE key = 'payments'").get().value; d.close();
  assert.doesNotMatch(raw, new RegExp(PLAT_SECRET)); assert.match(raw, /"hub_token":"enc:v1:/);
  // El código de un solo uso no se puede canjear dos veces
  assert.equal((await fetch(`${hubBase}/connect/exchange`, { method: 'POST', body: JSON.stringify({ code: back.searchParams.get('hub_code') }) })).status, 400);
});

test('la compra con Stripe pasa por Teducas Connect, sin comisión, y el aviso de pago llega reenviado', async () => {
  const st = client(site.base);
  await st.req('POST', '/registro', { form: { name: 'Eva', email: 'eva-hub@example.test', password: strongPassword() } });
  const buy = await st.req('POST', `/cursos/${course.slug}/comprar`, { form: { provider: 'stripe' } });
  assert.equal(buy.status, 302);
  const call = sim.log.filter((l) => l.path === '/v1/checkout/sessions').at(-1);
  assert.equal(call.headers['stripe-account'], 'acct_1SIMULADO');
  assert.equal(call.headers.authorization, `Bearer ${PLAT_SECRET}`);
  assert.match(call.headers['idempotency-key'], /^hub\d+-teducas-order-/);
  assert.doesNotMatch(call.body, /application_fee/);
  // Pagar: el simulador avisa al servicio central, que reenvía el aviso a la web (antes de que el alumno vuelva)
  const checkout = new URL(buy.headers.get('location'));
  await fetch(`${checkout.origin}${checkout.pathname}/pay`, { method: 'POST', redirect: 'manual' });
  const d = siteDb(); const o = d.prepare("SELECT status, note FROM orders WHERE provider = 'stripe' ORDER BY id DESC").get(); d.close();
  assert.equal(o.status, 'paid'); assert.match(o.note, /webhook/);
});

test('el proxy de Stripe solo acepta webs conectadas, rechaza comisiones y operaciones no previstas', async () => {
  // Segunda web (simulada a mano) conectada a la misma cuenta: canjea su propio código
  const back = await toSiteReturn('stripe');
  const ex = await fetch(`${hubBase}/connect/exchange`, { method: 'POST', body: JSON.stringify({ code: back.searchParams.get('hub_code') }) });
  assert.equal(ex.status, 200);
  const { token } = await ex.json();
  const proxy = (path, init = {}) => fetch(`${hubBase}/connect/stripe${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  assert.equal((await fetch(`${hubBase}/connect/stripe/v1/balance`, { headers: { Authorization: 'Bearer falso' } })).status, 401);
  assert.equal((await proxy('/v1/balance')).status, 200);
  assert.equal((await proxy('/v1/accounts/acct_1SIMULADO')).status, 404);
  assert.equal((await proxy('/v1/checkout/sessions', { method: 'POST', body: 'payment_intent_data[application_fee_amount]=100' })).status, 400);
});

test('Square: conecta a través de Teducas Connect y el token caducado lo renueva el servicio central', async () => {
  const back = await toSiteReturn('square');
  assert.equal((await admin.req('GET', back.pathname + back.search)).headers.get('location'), '/admin#/settings/payments?connected=square');
  const s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.square.oauth.location_id, 'LSIM1'); assert.ok(s.providers.includes('square'));
  const d = siteDb();
  const v = JSON.parse(d.prepare("SELECT value FROM options WHERE key = 'payments'").get().value);
  v.square.oauth.expires_at = new Date(Date.now() - 1000).toISOString();
  d.prepare("UPDATE options SET value = ? WHERE key = 'payments'").run(JSON.stringify(v)); d.close();
  const before = sim.log.length;
  const st = client(site.base);
  await st.req('POST', '/registro', { form: { name: 'Leo', email: 'leo-hub@example.test', password: strongPassword() } });
  const buy = await st.req('POST', `/cursos/${course.slug}/comprar`, { form: { provider: 'square' } });
  assert.equal(buy.status, 302);
  const refresh = sim.log.slice(before).find((l) => l.path === '/oauth2/token' && JSON.parse(l.body).grant_type === 'refresh_token');
  assert.ok(refresh, 'se pidió un token nuevo'); assert.equal(JSON.parse(refresh.body).client_secret, 'sq0csp-test');
  const checkout = new URL(buy.headers.get('location'));
  const pay = await fetch(`${checkout.origin}${checkout.pathname}/pay`, { method: 'POST', redirect: 'manual' });
  const ret = new URL(pay.headers.get('location'));
  assert.match((await st.req('GET', ret.pathname + ret.search)).text, /Ya tienes acceso/);
});

test('desconectar: Square se revoca; Stripe no, porque otra web sigue usando esa cuenta', async () => {
  const before = sim.log.length;
  for (const p of ['stripe', 'square']) assert.equal((await admin.api('POST', `/api/payments/connect/${p}/disconnect`)).status, 200);
  const s = (await admin.api('GET', '/api/payments/settings')).data;
  assert.equal(s.stripe.connect, null); assert.equal(s.square.oauth, null);
  const later = sim.log.slice(before);
  assert.ok(later.some((l) => l.path === '/oauth2/revoke'));
  assert.ok(!later.some((l) => l.path === '/oauth/deauthorize'));
});
