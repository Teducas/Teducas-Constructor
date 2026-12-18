'use strict';
// Pasarelas de pago: Stripe (Checkout) y Square (Payment Links), más una pasarela de pruebas sin cobro.
// Dos formas de conectar cada pasarela:
//   · Con un clic (Stripe Connect / Square OAuth), usando las credenciales de PLATAFORMA de Teducas (variables de entorno).
//   · Con claves manuales pegadas en el panel.
// Se usan las API REST oficiales con fetch, sin SDK. Todos los secretos se guardan cifrados (AES-256-GCM).
const crypto = require('crypto');
const D = require('./db');
const S = require('./security');

const SQUARE_VERSION = '2024-10-17';
const CURRENCIES = ['USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'GBP', 'CAD'];
const ZERO_DECIMAL = new Set(['CLP', 'JPY', 'KRW']);
const SQUARE_SCOPES = ['MERCHANT_PROFILE_READ', 'PAYMENTS_READ', 'PAYMENTS_WRITE', 'ORDERS_READ', 'ORDERS_WRITE'];

// URL base de las API (se pueden redirigir a un simulador local con variables de entorno)
const STRIPE_API = () => process.env.STRIPE_API_BASE || 'https://api.stripe.com';
const STRIPE_CONNECT = () => process.env.STRIPE_CONNECT_BASE || 'https://connect.stripe.com';
// Servicio central «Teducas Connect»: las webs sin credenciales de plataforma conectan Stripe y Square a través de él (como WordPress)
const HUB = () => (process.env.TEDUCAS_CONNECT_URL || 'https://connect.teducas.com').replace(/\/+$/, '');
const squareBaseFor = (env) => process.env.SQUARE_API_BASE || (env === 'production' ? 'https://connect.squareup.com' : 'https://connect.squareupsandbox.com');

// Credenciales de plataforma de Teducas (se configuran una vez en el servidor)
function platform() {
  const e = process.env;
  return {
    // Teducas no cobra comisión: el cliente solo paga la tarifa de su propio proveedor (Stripe o Square)
    stripe: { client_id: e.STRIPE_CONNECT_CLIENT_ID || '', secret: e.STRIPE_PLATFORM_SECRET_KEY || '', webhook_secret: e.STRIPE_PLATFORM_WEBHOOK_SECRET || '' },
    square: { app_id: e.SQUARE_APP_ID || '', app_secret: e.SQUARE_APP_SECRET || '', environment: e.SQUARE_ENVIRONMENT === 'production' ? 'production' : 'sandbox', webhook_key: e.SQUARE_WEBHOOK_SIGNATURE_KEY || '' },
  };
}
const stripePlatformReady = () => { const p = platform().stripe; return !!(p.client_id && p.secret); };
const squarePlatformReady = () => { const p = platform().square; return !!(p.app_id && p.app_secret); };

const DEFAULTS = {
  currency: 'USD',
  demo: { enabled: true },
  stripe: { enabled: false, publishable_key: '', secret_key: '', webhook_secret: '', connect: null },
  square: { enabled: false, environment: 'sandbox', location_id: '', access_token: '', webhook_signature_key: '', oauth: null },
};
const SECRET_FIELDS = { stripe: ['secret_key', 'webhook_secret'], square: ['access_token', 'webhook_signature_key'] };
const err = (status, message) => Object.assign(new Error(message), { status });

function raw() {
  const o = D.getOption('payments') || {};
  return { currency: o.currency || DEFAULTS.currency, demo: { ...DEFAULTS.demo, ...o.demo }, stripe: { ...DEFAULTS.stripe, ...o.stripe }, square: { ...DEFAULTS.square, ...o.square } };
}
const save = (r) => D.setOption('payments', r);
// Ajustes con los secretos manuales descifrados (solo para uso interno del servidor)
function settings() {
  const r = raw();
  for (const [p, fields] of Object.entries(SECRET_FIELDS)) for (const f of fields) r[p][f] = S.decrypt(r[p][f]);
  return r;
}

// ---------- credenciales efectivas ----------
function stripeCreds(s = settings()) {
  const cn = s.stripe.connect;
  // Conectada a través del servicio central: las llamadas pasan por él, que añade la clave de plataforma
  if (cn && cn.account_id && cn.hub_token) return { key: S.decrypt(cn.hub_token), base: `${HUB()}/connect/stripe`, label: cn.account_id, mode: 'connect' };
  if (cn && cn.account_id && stripePlatformReady()) return { key: platform().stripe.secret, account: cn.account_id, label: cn.account_id, mode: 'connect' };
  if (s.stripe.secret_key) return { key: s.stripe.secret_key, mode: 'keys' };
  return null;
}
function squareConnected(s = raw()) { const o = s.square.oauth; return !!(o && o.access_token && (o.hub_token || squarePlatformReady())); }
async function squareCreds(s = settings()) {
  if (squareConnected(s)) {
    let o = s.square.oauth;
    // Los tokens OAuth de Square caducan a los 30 días: se renuevan solos si quedan menos de 7
    if (!o.expires_at || Date.parse(o.expires_at) - Date.now() < 7 * 864e5) o = await squareRefresh();
    return { token: S.decrypt(o.access_token), location_id: o.location_id, environment: o.environment, mode: 'oauth' };
  }
  if (s.square.access_token && s.square.location_id) return { token: s.square.access_token, location_id: s.square.location_id, environment: s.square.environment, mode: 'keys' };
  return null;
}

// Ajustes para mostrar en el panel: nunca se devuelven los secretos
function publicSettings() {
  const r = raw();
  const s = settings();
  for (const [p, fields] of Object.entries(SECRET_FIELDS)) for (const f of fields) {
    const v = s[p][f];
    r[p][f] = '';
    r[p][f + '_set'] = !!v;
    r[p][f + '_hint'] = v ? '•••• ' + v.slice(-4) : '';
  }
  const c = r.stripe.connect;
  r.stripe.connect = c && c.account_id && (c.hub_token || stripePlatformReady()) ? { account_id: c.account_id, name: c.name, livemode: !!c.livemode, connected_at: c.connected_at } : null;
  const o = r.square.oauth;
  r.square.oauth = o && o.access_token && (o.hub_token || squarePlatformReady()) ? { merchant_id: o.merchant_id, business_name: o.business_name, location_id: o.location_id, locations: o.locations || [], environment: o.environment, expires_at: o.expires_at, connected_at: o.connected_at } : null;
  const pf = platform();
  r.platform = { stripe_ready: stripePlatformReady() || !!HUB(), square_ready: squarePlatformReady() || !!HUB(), via_hub: !stripePlatformReady(), square_environment: pf.square.environment,
    stripe_webhook_ready: !!pf.stripe.webhook_secret, square_webhook_ready: !!pf.square.webhook_key };
  r.providers = enabledProviders();
  return { ...r, currencies: CURRENCIES };
}
function update(body) {
  const cur = raw();
  const next = { ...cur, currency: CURRENCIES.includes(body.currency) ? body.currency : cur.currency };
  if (body.demo) next.demo = { enabled: !!body.demo.enabled };
  for (const p of ['stripe', 'square']) {
    if (!body[p]) continue;
    const b = body[p];
    const n = { ...cur[p], enabled: b.enabled === undefined ? cur[p].enabled : !!b.enabled };
    if (p === 'stripe' && b.publishable_key !== undefined) {
      if (b.publishable_key && !/^pk_(test|live)_[\w]+$/.test(b.publishable_key)) throw err(400, 'La clave publicable de Stripe debe empezar por pk_test_ o pk_live_.');
      n.publishable_key = String(b.publishable_key).trim();
    }
    if (p === 'square') {
      if (b.environment) n.environment = b.environment === 'production' ? 'production' : 'sandbox';
      if (b.location_id !== undefined) n.location_id = String(b.location_id).trim();
      if (b.oauth_location_id && n.oauth && (n.oauth.locations || []).some((l) => l.id === b.oauth_location_id)) n.oauth = { ...n.oauth, location_id: b.oauth_location_id };
    }
    for (const f of SECRET_FIELDS[p]) {
      if (b['clear_' + f]) n[f] = '';
      else if (b[f]) {
        const v = String(b[f]).trim();
        if (p === 'stripe' && f === 'secret_key' && !/^(sk|rk)_(test|live)_[\w]+$/.test(v)) throw err(400, 'La clave secreta de Stripe debe empezar por sk_test_ o sk_live_.');
        if (p === 'stripe' && f === 'webhook_secret' && !/^whsec_[\w]+$/.test(v)) throw err(400, 'El secreto del webhook de Stripe debe empezar por whsec_.');
        n[f] = S.encrypt(v);
      }
    }
    next[p] = n;
  }
  save(next);
  return publicSettings();
}
function enabledProviders() {
  const s = settings();
  const out = [];
  if (s.stripe.enabled && stripeCreds(s)) out.push('stripe');
  if (s.square.enabled && (squareConnected(s) ? !!s.square.oauth.location_id : !!(s.square.access_token && s.square.location_id))) out.push('square');
  if (s.demo.enabled) out.push('demo');
  return out;
}
const toMinor = (cents, currency) => (ZERO_DECIMAL.has(currency) ? Math.round(cents / 100) : cents);

async function call(url, { method = 'GET', headers = {}, body } = {}) {
  let res;
  try { res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(15000) }); }
  catch (e) { throw err(502, 'No se pudo contactar con la pasarela de pago: ' + e.message); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error_description || data.error?.message || (typeof data.error === 'string' ? data.error : '') || data.errors?.[0]?.detail || data.message || `Error ${res.status}`;
    throw err(502, 'La pasarela respondió: ' + msg);
  }
  return data;
}

// ================= Stripe =================
const stripeHeaders = (c, extra = {}) => ({ Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20', ...(c.account ? { 'Stripe-Account': c.account } : {}), ...extra });
async function stripeCheckout(c, order, baseUrl) {
  const minor = toMinor(order.amount_cents, order.currency);
  const p = new URLSearchParams({
    mode: 'payment',
    success_url: `${baseUrl}/pago/exito?order=${order.id}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/pago/cancelado?order=${order.id}`,
    client_reference_id: String(order.id),
    'metadata[order_id]': String(order.id),
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': order.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(minor),
    'line_items[0][price_data][product_data][name]': order.course_title.slice(0, 250),
  });
  if (order.email) p.set('customer_email', order.email);
  // Sin application_fee: el 100 % del importe (menos la tarifa del proveedor) va a la cuenta del cliente
  const data = await call(`${c.base || STRIPE_API()}/v1/checkout/sessions`, { method: 'POST', headers: stripeHeaders(c, { 'Idempotency-Key': `teducas-order-${order.id}` }), body: p.toString() });
  return { url: data.url, ref: data.id };
}
async function stripeIsPaid(c, order, sessionId) {
  if (!sessionId || sessionId !== order.provider_ref) return false;
  const data = await call(`${c.base || STRIPE_API()}/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, { headers: stripeHeaders(c) });
  return data.payment_status === 'paid' && String(data.metadata?.order_id) === String(order.id) && data.amount_total === toMinor(order.amount_cents, order.currency);
}
// Verifica la cabecera Stripe-Signature: t=timestamp,v1=HMAC_SHA256(secreto, `${t}.${cuerpo}`)
function verifyStripeSignature(rawBody, header, secret, toleranceSec = 300) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(',').map((kv) => kv.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header).split(',').filter((kv) => kv.trim().startsWith('v1=')).map((kv) => kv.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  return sigs.some((sig) => S.safeEqual(sig, expected));
}
// viaHub: el evento ya llegó verificado desde el servicio central (firma comprobada con hubSignatureOk)
function parseStripeEvent(rawBody, header, viaHub = false) {
  const s = settings();
  const pf = platform().stripe;
  let viaPlatform = viaHub;
  if (!viaHub && !verifyStripeSignature(rawBody, header, s.stripe.webhook_secret)) {
    if (!verifyStripeSignature(rawBody, header, pf.webhook_secret)) throw err(400, 'Firma de Stripe no válida');
    viaPlatform = true;
  }
  const ev = JSON.parse(rawBody);
  // Con Stripe Connect, el webhook de la plataforma recibe eventos de todas las cuentas: solo se acepta la conectada aquí
  if (viaPlatform && (!s.stripe.connect || ev.account !== s.stripe.connect.account_id)) return { eventId: ev.id, action: 'ignore' };
  const obj = ev.data && ev.data.object;
  if (ev.type === 'account.application.deauthorized' && viaPlatform) return { eventId: ev.id, action: 'disconnected' };
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
    if (obj.payment_status !== 'paid') return { eventId: ev.id, action: 'ignore' };
    return { eventId: ev.id, action: 'paid', orderId: Number(obj.metadata?.order_id || obj.client_reference_id), ref: obj.id, amount: obj.amount_total };
  }
  if (ev.type === 'checkout.session.expired' || ev.type === 'checkout.session.async_payment_failed') return { eventId: ev.id, action: 'failed', orderId: Number(obj.metadata?.order_id || obj.client_reference_id), ref: obj.id };
  return { eventId: ev.id, action: 'ignore' };
}

// Stripe Connect (OAuth para cuentas Standard)
function stripeAuthorizeUrl(state, redirectUri) {
  if (!stripePlatformReady()) throw err(400, 'La conexión con un clic de Stripe no está configurada en este servidor.');
  const q = new URLSearchParams({ response_type: 'code', client_id: platform().stripe.client_id, scope: 'read_write', state, redirect_uri: redirectUri });
  return `${STRIPE_CONNECT()}/oauth/authorize?${q}`;
}
// Canjea el código de autorización por la cuenta conectada (lo usan esta web y el servicio central)
async function stripeExchange(code) {
  const pf = platform().stripe;
  const tok = await call(`${STRIPE_CONNECT()}/oauth/token`, { method: 'POST', headers: { Authorization: `Bearer ${pf.secret}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code }).toString() });
  if (!/^acct_\w+$/.test(tok.stripe_user_id || '')) throw err(502, 'Stripe no devolvió una cuenta válida.');
  let name = '';
  try {
    const acc = await call(`${STRIPE_API()}/v1/accounts/${tok.stripe_user_id}`, { headers: { Authorization: `Bearer ${pf.secret}`, 'Stripe-Version': '2024-06-20' } });
    name = acc.business_profile?.name || acc.settings?.dashboard?.display_name || acc.email || '';
  } catch { /* el nombre es opcional */ }
  return { account_id: tok.stripe_user_id, livemode: !!tok.livemode, name: String(name).slice(0, 120) };
}
function saveStripeConnect(a, extra = {}) {
  const r = raw();
  r.stripe = { ...r.stripe, enabled: true, connect: { account_id: a.account_id, livemode: !!a.livemode, name: String(a.name || '').slice(0, 120), connected_at: D.now(), ...extra } };
  save(r);
  return publicSettings();
}
const stripeConnect = async (code) => saveStripeConnect(await stripeExchange(code));
async function stripeDeauthorize(acct) {
  const pf = platform().stripe;
  try { await call(`${STRIPE_CONNECT()}/oauth/deauthorize`, { method: 'POST', headers: { Authorization: `Bearer ${pf.secret}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: pf.client_id, stripe_user_id: acct }).toString() }); }
  catch (e) { console.error('[stripe] deauthorize', e.message); }
}
async function stripeDisconnect() {
  const r = raw();
  const cn = r.stripe.connect;
  if (cn && cn.hub_token) await hubCall('/connect/stripe/disconnect', cn.hub_token).catch((e) => console.error('[stripe] desconectar en Teducas Connect', e.message));
  else if (cn && cn.account_id && stripePlatformReady()) await stripeDeauthorize(cn.account_id);
  r.stripe = { ...r.stripe, connect: null, enabled: !!r.stripe.secret_key && r.stripe.enabled };
  save(r);
  return publicSettings();
}

// ================= Square =================
const squareHeaders = (c) => ({ Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json', 'Square-Version': SQUARE_VERSION });
async function squareCheckout(c, order, baseUrl) {
  const body = {
    idempotency_key: `teducas-order-${order.id}`,
    order: { location_id: c.location_id, reference_id: String(order.id),
      line_items: [{ name: order.course_title.slice(0, 500), quantity: '1', base_price_money: { amount: toMinor(order.amount_cents, order.currency), currency: order.currency } }] },
    checkout_options: { redirect_url: `${baseUrl}/pago/exito?order=${order.id}` },
    ...(order.email ? { pre_populated_data: { buyer_email: order.email } } : {}),
  };
  const data = await call(`${squareBaseFor(c.environment)}/v2/online-checkout/payment-links`, { method: 'POST', headers: squareHeaders(c), body: JSON.stringify(body) });
  return { url: data.payment_link.url, ref: data.payment_link.order_id };
}
async function squareIsPaid(c, order) {
  if (!order.provider_ref) return false;
  const data = await call(`${squareBaseFor(c.environment)}/v2/orders/${encodeURIComponent(order.provider_ref)}`, { headers: squareHeaders(c) });
  const o = data.order || {};
  const due = o.net_amount_due_money ? o.net_amount_due_money.amount : null;
  const paidTenders = (o.tenders || []).reduce((a, t) => a + (t.amount_money?.amount || 0), 0);
  return String(o.reference_id) === String(order.id) && (o.state === 'COMPLETED' || (paidTenders >= toMinor(order.amount_cents, order.currency) && due === 0));
}
// Verifica x-square-hmacsha256-signature = base64(HMAC_SHA256(clave, URL_de_notificación + cuerpo))
function verifySquareSignature(rawBody, header, key, notificationUrl) {
  if (!key || !header) return false;
  const expected = crypto.createHmac('sha256', key).update(notificationUrl + rawBody).digest('base64');
  return S.safeEqual(header, expected);
}
function parseSquareEvent(rawBody, header, notificationUrl, viaHub = false) {
  const s = settings();
  let viaPlatform = viaHub;
  if (!viaHub && !verifySquareSignature(rawBody, header, s.square.webhook_signature_key, notificationUrl)) {
    if (!verifySquareSignature(rawBody, header, platform().square.webhook_key, notificationUrl)) throw err(400, 'Firma de Square no válida');
    viaPlatform = true;
  }
  const ev = JSON.parse(rawBody);
  if (viaPlatform && (!s.square.oauth || ev.merchant_id !== s.square.oauth.merchant_id)) return { eventId: ev.event_id, action: 'ignore' };
  if (ev.type === 'oauth.authorization.revoked' && viaPlatform) return { eventId: ev.event_id, action: 'disconnected' };
  const pay = ev.data && ev.data.object && ev.data.object.payment;
  if ((ev.type === 'payment.updated' || ev.type === 'payment.created') && pay) {
    if (pay.status === 'COMPLETED') return { eventId: ev.event_id, action: 'paid', squareOrderId: pay.order_id, amount: pay.amount_money?.amount };
    if (pay.status === 'FAILED' || pay.status === 'CANCELED') return { eventId: ev.event_id, action: 'failed', squareOrderId: pay.order_id };
  }
  return { eventId: ev.event_id, action: 'ignore' };
}

// Square OAuth
function squareAuthorizeUrl(state) {
  if (!squarePlatformReady()) throw err(400, 'La conexión con un clic de Square no está configurada en este servidor.');
  const pf = platform().square;
  const q = new URLSearchParams({ client_id: pf.app_id, scope: SQUARE_SCOPES.join(' '), session: 'false', state });
  return `${squareBaseFor(pf.environment)}/oauth2/authorize?${q}`;
}
async function squareLocations(token, environment) {
  const d = await call(`${squareBaseFor(environment)}/v2/locations`, { headers: squareHeaders({ token }) });
  return (d.locations || []).filter((l) => !l.status || l.status === 'ACTIVE').map((l) => ({ id: l.id, name: l.name, currency: l.currency, business_name: l.business_name || '' }));
}
// Canjea el código de autorización por los tokens del negocio (lo usan esta web y el servicio central)
async function squareExchange(code, redirectUri) {
  const pf = platform().square;
  const tok = await call(`${squareBaseFor(pf.environment)}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Square-Version': SQUARE_VERSION },
    body: JSON.stringify({ client_id: pf.app_id, client_secret: pf.app_secret, code, grant_type: 'authorization_code', redirect_uri: redirectUri }) });
  if (!tok.access_token || !tok.refresh_token) throw err(502, 'Square no devolvió los permisos esperados.');
  const locations = await squareLocations(tok.access_token, pf.environment);
  if (!locations.length) throw err(400, 'Tu cuenta de Square no tiene ninguna ubicación activa. Crea una en el panel de Square y vuelve a conectar.');
  return { merchant_id: tok.merchant_id, access_token: tok.access_token, refresh_token: tok.refresh_token, expires_at: tok.expires_at, environment: pf.environment, locations };
}
function saveSquareOauth(t, extra = {}) {
  const cur = raw().currency;
  const loc = t.locations.find((l) => l.currency === cur) || t.locations[0];
  const r = raw();
  r.square = { ...r.square, enabled: true, oauth: { merchant_id: t.merchant_id, access_token: S.encrypt(t.access_token), refresh_token: S.encrypt(t.refresh_token || ''), expires_at: t.expires_at,
    environment: t.environment, location_id: loc.id, locations: t.locations, business_name: loc.business_name || loc.name, connected_at: D.now(), ...extra } };
  save(r);
  return publicSettings();
}
const squareConnect = async (code, redirectUri) => saveSquareOauth(await squareExchange(code, redirectUri));
// Renovar exige el secreto de la aplicación: si la web está conectada a través del servicio central, lo hace él
async function squareTokenRefresh(refreshToken, environment) {
  const pf = platform().square;
  return call(`${squareBaseFor(environment)}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Square-Version': SQUARE_VERSION },
    body: JSON.stringify({ client_id: pf.app_id, client_secret: pf.app_secret, grant_type: 'refresh_token', refresh_token: refreshToken }) });
}
async function squareRefresh() {
  const r = raw();
  const o = r.square.oauth;
  if (!o) throw err(400, 'Square no está conectado.');
  const tok = o.hub_token ? await hubCall('/connect/square/refresh', o.hub_token) : await squareTokenRefresh(S.decrypt(o.refresh_token), o.environment);
  r.square.oauth = { ...o, access_token: S.encrypt(tok.access_token), refresh_token: tok.refresh_token ? S.encrypt(tok.refresh_token) : o.refresh_token, expires_at: tok.expires_at };
  save(r);
  return r.square.oauth;
}
async function squareRevoke(who, environment) {
  const pf = platform().square;
  try { await call(`${squareBaseFor(environment)}/oauth2/revoke`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Client ${pf.app_secret}`, 'Square-Version': SQUARE_VERSION }, body: JSON.stringify({ client_id: pf.app_id, ...who }) }); }
  catch (e) { console.error('[square] revoke', e.message); }
}
async function squareDisconnect() {
  const r = raw();
  const o = r.square.oauth;
  if (o && o.hub_token) await hubCall('/connect/square/disconnect', o.hub_token).catch((e) => console.error('[square] desconectar en Teducas Connect', e.message));
  else if (o && squarePlatformReady()) await squareRevoke({ access_token: S.decrypt(o.access_token) }, o.environment);
  r.square = { ...r.square, oauth: null, enabled: !!(r.square.access_token && r.square.location_id) && r.square.enabled };
  save(r);
  return publicSettings();
}
// Desconexión iniciada desde la pasarela (el cliente revocó el acceso en Stripe o Square)
function markDisconnected(provider) {
  const r = raw();
  if (provider === 'stripe') r.stripe = { ...r.stripe, connect: null };
  else r.square = { ...r.square, oauth: null };
  save(r);
}

// ================= Cliente del servicio central «Teducas Connect» =================
// La web no tiene credenciales de plataforma: el clic pasa por el servicio central, que devuelve un token propio de esta web
const hubCall = (path, encToken, body) => call(`${HUB()}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${S.decrypt(encToken)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
const hubStartUrl = (prov, returnUrl, state) => `${HUB()}/connect/${prov}/start?${new URLSearchParams({ return: returnUrl, state })}`;
async function hubConnect(prov, code) {
  const d = await call(`${HUB()}/connect/exchange`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  if (d.provider !== prov || !d.token) throw err(502, 'Teducas Connect no devolvió una conexión válida.');
  const extra = { hub_token: S.encrypt(d.token) };
  if (prov === 'stripe') return saveStripeConnect(d, extra);
  if (!Array.isArray(d.locations) || !d.locations.length) throw err(502, 'Teducas Connect no devolvió ubicaciones de Square.');
  return saveSquareOauth(d, extra);
}
// Los avisos de pago reenviados por el servicio central van firmados con el hash del token de esta web
function hubSignatureOk(prov, rawBody, sig) {
  const s = settings();
  const t = prov === 'stripe' ? s.stripe.connect?.hub_token : s.square.oauth?.hub_token;
  if (!t || !sig) return false;
  return S.safeEqual(sig, crypto.createHmac('sha256', S.hashToken(S.decrypt(t))).update(rawBody).digest('hex'));
}

// ================= Interfaz común =================
async function createCheckout(provider, order, baseUrl) {
  if (!enabledProviders().includes(provider)) throw err(400, 'Ese método de pago no está disponible.');
  if (provider === 'stripe') return stripeCheckout(stripeCreds(), order, baseUrl);
  if (provider === 'square') return squareCheckout(await squareCreds(), order, baseUrl);
  return { url: `${baseUrl}/pago/demo?order=${order.id}`, ref: 'demo_' + crypto.randomBytes(6).toString('hex') };
}
async function isPaid(order, query) {
  if (order.provider === 'stripe') { const c = stripeCreds(); return !!c && stripeIsPaid(c, order, query.session_id); }
  if (order.provider === 'square') { const c = await squareCreds(); return !!c && squareIsPaid(c, order); }
  return false;
}
async function testConnection(provider) {
  if (provider === 'stripe') {
    const c = stripeCreds();
    if (!c) throw err(400, 'Stripe no está conectado.');
    const b = await call(`${c.base || STRIPE_API()}/v1/balance`, { headers: stripeHeaders(c) });
    const mode = c.mode === 'connect' ? `cuenta conectada ${c.label}` : c.key.startsWith('sk_live') ? 'modo real' : 'modo de prueba';
    return { ok: true, message: `Conexión correcta con Stripe (${mode}). Monedas: ${(b.available || []).map((x) => String(x.currency).toUpperCase()).join(', ') || '—'}` };
  }
  if (provider === 'square') {
    const c = await squareCreds();
    if (!c) throw err(400, 'Square no está conectado.');
    const locs = await squareLocations(c.token, c.environment);
    const loc = locs.find((l) => l.id === c.location_id);
    return { ok: true, message: loc ? `Conexión correcta con Square (${c.environment}). Ubicación: ${loc.name} · ${loc.currency}` : `Conexión correcta, pero la ubicación «${c.location_id || '—'}» no existe. Disponibles: ${locs.map((l) => `${l.name} (${l.id})`).join(', ')}` };
  }
  throw err(400, 'Pasarela desconocida');
}
// Orígenes externos a los que se redirige al pagar (para la política de seguridad de contenidos)
function checkoutOrigins() {
  const extra = [process.env.STRIPE_API_BASE, process.env.SQUARE_API_BASE, process.env.STRIPE_CONNECT_BASE].filter(Boolean).map((u) => { try { return new URL(u).origin; } catch { return ''; } }).filter(Boolean);
  return [...new Set(extra)];
}

module.exports = {
  settings, publicSettings, update, enabledProviders, createCheckout, isPaid, testConnection, parseStripeEvent, parseSquareEvent,
  verifyStripeSignature, verifySquareSignature, CURRENCIES, ZERO_DECIMAL,
  stripePlatformReady, squarePlatformReady, stripeAuthorizeUrl, stripeConnect, stripeDisconnect, squareAuthorizeUrl, squareConnect, squareDisconnect, markDisconnected, checkoutOrigins,
  // Servicio central y su cliente
  platform, STRIPE_API, stripeExchange, stripeDeauthorize, squareExchange, squareTokenRefresh, squareRevoke, hubStartUrl, hubConnect, hubSignatureOk,
};
