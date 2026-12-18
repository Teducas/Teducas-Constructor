'use strict';
// «Teducas Connect»: servicio central de conexión con un clic, como el que usa el plugin de Stripe de WordPress.
// Solo actúa en el servidor que tiene las credenciales de plataforma (variables de entorno). Cada web de cliente
// conecta su cuenta de Stripe o Square a través de él sin tener ninguna clave: las claves de plataforma nunca salen
// de aquí. Teducas no cobra comisión: el proxy de Stripe rechaza cualquier petición con application_fee.
const crypto = require('crypto');
const D = require('./db');
const S = require('./security');
const P = require('./payments');

const ready = (prov) => (prov === 'stripe' ? P.stripePlatformReady() : P.squarePlatformReady());
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const vuelta = (base, prov) => `${base}/pagos/conectar/${prov}/vuelta`;
// Llamadas que una web puede hacer a Stripe a través del servicio central (nada más)
const STRIPE_ALLOWED = [['POST', /^\/v1\/checkout\/sessions$/], ['GET', /^\/v1\/checkout\/sessions\/cs_\w+$/], ['GET', /^\/v1\/balance$/]];

// 1) La web de cliente envía aquí al administrador; se le redirige a Stripe/Square con la vuelta de este servidor
function start(prov, q, base) {
  if (!ready(prov)) fail(404, 'Teducas Connect no tiene configurada esta pasarela.');
  let ret = null;
  try { ret = new URL(q.get('return') || ''); } catch { /* no válida */ }
  if (!ret || !/^https?:$/.test(ret.protocol) || ret.pathname !== `/pagos/conectar/${prov}/vuelta` || ret.search || ret.hash) fail(400, 'Dirección de vuelta no válida.');
  const st = String(q.get('state') || '');
  if (!st || st.length > 2000) fail(400, 'Falta el estado de la conexión.');
  const state = S.signJwt({ typ: 'hub', prov, ret: ret.href, st }, 600);
  return prov === 'stripe' ? P.stripeAuthorizeUrl(state, vuelta(base, 'stripe')) : P.squareAuthorizeUrl(state);
}

// 2) Vuelta desde Stripe/Square (la misma URL de vuelta que la conexión propia; se distingue por el state «hub»)
async function callback(claims, qs, base) {
  const back = (q) => `${claims.ret}?${new URLSearchParams({ ...q, state: claims.st })}`;
  const fresh = D.run('INSERT OR IGNORE INTO webhook_events(provider, event_id, received) VALUES(?,?,?)', 'hub-state', S.hashToken(qs.get('state')), D.now()).changes;
  if (!fresh) return back({ error: 'Este enlace de conexión ya se usó.' });
  if (qs.get('error')) return back({ error: qs.get('error') });
  const code = qs.get('code');
  if (!code) return back({ error: 'No se recibió la autorización.' });
  try {
    const prov = claims.prov;
    const d = prov === 'stripe' ? await P.stripeExchange(code) : await P.squareExchange(code, vuelta(base, 'square'));
    const { refresh_token: refresh, ...info } = d;
    const hubCode = S.randomToken(24);
    D.run('INSERT INTO hub_links(site, provider, account, info, secret, code_hash, code_expires, created) VALUES(?,?,?,?,?,?,?,?)',
      new URL(claims.ret).origin, prov, d.account_id || d.merchant_id, S.encrypt(JSON.stringify(info)), S.encrypt(refresh || ''), S.hashToken(hubCode), Date.now() + 600e3, D.now());
    return back({ hub_code: hubCode });
  } catch (e) { console.error('[teducas-connect]', claims.prov, e.message); return back({ error: e.message }); }
}

// 3) La web canjea el código de un solo uso por su token (y los datos de la cuenta conectada)
function exchange(code) {
  const row = D.get('SELECT * FROM hub_links WHERE code_hash = ? AND code_expires > ?', S.hashToken(String(code || '')), Date.now());
  if (!row) fail(400, 'El código de conexión no es válido o ha caducado.');
  const token = S.randomToken(32);
  D.run("UPDATE hub_links SET token_hash = ?, code_hash = NULL, info = '' WHERE id = ?", S.hashToken(token), row.id);
  return { provider: row.provider, token, ...JSON.parse(S.decrypt(row.info) || '{}') };
}

function linkOf(req, prov) {
  const t = String(req.headers.authorization || '').replace(/^Bearer /, '');
  const row = t && D.get('SELECT * FROM hub_links WHERE token_hash = ? AND provider = ?', S.hashToken(t), prov);
  if (!row) fail(401, 'Conexión no reconocida por Teducas Connect.');
  return row;
}

// 4) Proxy de Stripe: añade la clave de plataforma y la cuenta conectada de esa web
async function stripeProxy(req, res, path, body) {
  const row = linkOf(req, 'stripe');
  if (!STRIPE_ALLOWED.some(([m, re]) => m === req.method && re.test(path))) fail(404, 'Operación no permitida.');
  if (/application_fee/i.test(body)) fail(400, 'Teducas no cobra comisión.');
  const idem = req.headers['idempotency-key'];
  const r = await fetch(P.STRIPE_API() + path, {
    method: req.method,
    headers: { Authorization: `Bearer ${P.platform().stripe.secret}`, 'Stripe-Account': row.account, 'Stripe-Version': '2024-06-20', 'Content-Type': 'application/x-www-form-urlencoded',
      // Varias webs pueden compartir cuenta: la clave de idempotencia se separa por conexión
      ...(idem ? { 'Idempotency-Key': `hub${row.id}-${idem}` } : {}) },
    body: req.method === 'POST' ? body : undefined, signal: AbortSignal.timeout(15000),
  });
  res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(await r.text());
}

// 5) Renovación del token de Square (necesita el secreto de la aplicación, que solo está aquí)
async function squareRefresh(req) {
  const row = linkOf(req, 'square');
  const tok = await P.squareTokenRefresh(S.decrypt(row.secret), P.platform().square.environment);
  if (tok.refresh_token) D.run('UPDATE hub_links SET secret = ? WHERE id = ?', S.encrypt(tok.refresh_token), row.id);
  return { access_token: tok.access_token, expires_at: tok.expires_at };
}

// 6) Desconectar: solo se revoca en la pasarela si ninguna otra web usa esa misma cuenta
async function disconnect(req, prov) {
  const row = linkOf(req, prov);
  D.run('DELETE FROM hub_links WHERE id = ?', row.id);
  if (D.get('SELECT 1 FROM hub_links WHERE provider = ? AND account = ? AND token_hash IS NOT NULL', prov, row.account)) return { ok: true };
  if (prov === 'stripe') await P.stripeDeauthorize(row.account);
  else await P.squareRevoke({ merchant_id: row.account }, P.platform().square.environment);
  return { ok: true };
}

// 7) Reenvía los avisos de la plataforma a la web que conectó esa cuenta, firmados con el hash de su token
// shortcut: sin reintentos si la web no responde; la web vuelve a comprobar el pago cuando el alumno regresa de pagar
async function forward(provider, rawBody, headers, notificationUrl) {
  if (!ready(provider)) return;
  const pf = P.platform();
  const ok = provider === 'stripe' ? P.verifyStripeSignature(rawBody, headers['stripe-signature'], pf.stripe.webhook_secret)
    : P.verifySquareSignature(rawBody, headers['x-square-hmacsha256-signature'], pf.square.webhook_key, notificationUrl);
  if (!ok) return;
  let ev; try { ev = JSON.parse(rawBody); } catch { return; }
  const account = provider === 'stripe' ? ev.account : ev.merchant_id;
  if (!account) return;
  const rows = D.all('SELECT * FROM hub_links WHERE provider = ? AND account = ? AND token_hash IS NOT NULL', provider, String(account));
  await Promise.all(rows.map((row) => fetch(`${row.site}/webhooks/hub/${provider}`, {
    method: 'POST', body: rawBody, signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', 'X-Teducas-Signature': crypto.createHmac('sha256', row.token_hash).update(rawBody).digest('hex') },
  }).catch((e) => console.error('[teducas-connect] reenvío a', row.site, e.message))));
  if (ev.type === 'account.application.deauthorized' || ev.type === 'oauth.authorization.revoked') D.run('DELETE FROM hub_links WHERE provider = ? AND account = ?', provider, String(account));
}

// Rutas públicas del servicio central (/connect/…); devuelve true si atendió la petición
async function handle(req, res, url, h, base) {
  const p = url.pathname;
  if (!p.startsWith('/connect/')) return false;
  let m;
  try {
    if ((m = p.match(/^\/connect\/(stripe|square)\/start$/)) && req.method === 'GET') return h.redirect(res, start(m[1], url.searchParams, base)), true;
    if (req.method !== 'POST' && !(req.method === 'GET' && p.startsWith('/connect/stripe/v1/'))) fail(405, 'Método no permitido.');
    const body = req.method === 'POST' ? (await h.readBody(req, 1e5)).toString('utf8') : '';
    if ((m = p.match(/^\/connect\/stripe(\/v1\/.+)$/))) return await stripeProxy(req, res, m[1], body), true;
    if (p === '/connect/exchange') return h.json(res, exchange(JSON.parse(body || '{}').code)), true;
    if (p === '/connect/square/refresh') return h.json(res, await squareRefresh(req)), true;
    if ((m = p.match(/^\/connect\/(stripe|square)\/disconnect$/))) return h.json(res, await disconnect(req, m[1])), true;
    fail(404, 'Ruta de Teducas Connect no encontrada.');
  } catch (e) {
    if (!e.status) console.error('[teducas-connect]', e.message);
    return h.json(res, { error: e.status ? e.message : 'Error interno de Teducas Connect.' }, e.status || 500), true;
  }
  return true;
}

module.exports = { handle, callback, forward };
