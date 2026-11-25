'use strict';
// Simulador LOCAL de Stripe y Square: imita sus pantallas de autorización (OAuth) y de pago, y las API que usa Teducas.
// Sirve para probar la conexión con un clic y las compras sin credenciales reales. No cobra nada ni contacta con nadie.
// Uso directo: node scripts/pasarelas-simuladas.js  (puerto 8090, sitio en http://localhost:8080)
const http = require('http');
const crypto = require('crypto');

function start({ port = 8090, site = 'http://localhost:8080', stripeSecret = 'sk_test_simulado', stripeWebhookSecret = '' } = {}) {
  const self = `http://localhost:${port}`;
  const log = [];
  const codes = new Map(); const tokens = new Set(); const sessions = new Map(); const sqOrders = new Map();
  let n = 0;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const page = (brand, title, inner) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
    <style>body{margin:0;font:15px/1.5 system-ui,sans-serif;background:${brand === 'stripe' ? '#f6f9fc' : '#f2f2f2'};color:#1a1f36;display:grid;place-items:center;min-height:100vh}
    .card{background:#fff;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.12);padding:32px;width:min(420px,92vw)}
    .tag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:3px 9px;border-radius:99px;background:#fff3cd;color:#7a5900;margin-bottom:14px}
    h1{font-size:22px;margin:0 0 8px}.logo{font-weight:800;font-size:20px;color:${brand === 'stripe' ? '#635bff' : '#000'};margin-bottom:18px}
    .btn{display:block;width:100%;padding:13px;border:0;border-radius:9px;font:600 15px system-ui;cursor:pointer;margin-top:10px;background:${brand === 'stripe' ? '#635bff' : '#000'};color:#fff;text-align:center;text-decoration:none}
    .btn.alt{background:#fff;color:#1a1f36;border:1px solid #d0d5dd}.sum{display:flex;justify-content:space-between;padding:14px;border-radius:9px;background:#f6f8fa;margin:16px 0}
    ul{padding-left:18px;color:#475467}</style></head><body><div class="card"><div class="tag">Simulador local · sin cargos reales</div><div class="logo">${brand === 'stripe' ? 'Stripe (simulado)' : 'Square (simulado)'}</div>${inner}</div></body></html>`;
  const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
  const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  const html = (res, body) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(body); };
  const go = (res, to) => { res.writeHead(302, { Location: to }); res.end(); };
  const bearer = (req) => String(req.headers.authorization || '').replace(/^Bearer /, '');

  async function sendStripeWebhook(sess) {
    if (!stripeWebhookSecret) return;
    const body = JSON.stringify({ id: 'evt_sim_' + (++n), type: 'checkout.session.completed', account: sess.account || undefined,
      data: { object: { id: sess.id, payment_status: 'paid', amount_total: sess.amount, metadata: sess.metadata, client_reference_id: sess.metadata.order_id } } });
    const t = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', stripeWebhookSecret).update(`${t}.${body}`).digest('hex');
    try { await fetch(`${site}/webhooks/stripe`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${sig}` }, body }); } catch { /* el sitio puede no estar arrancado */ }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, self);
    const p = url.pathname; const q = url.searchParams;
    const body = req.method === 'POST' ? await readBody(req) : '';
    log.push({ method: req.method, path: p, headers: { ...req.headers }, body, query: Object.fromEntries(q) });
    let m;
    // ---------- Stripe: OAuth ----------
    if (p === '/oauth/authorize') {
      const back = q.get('redirect_uri');
      return html(res, page('stripe', 'Conectar con Teducas', `<h1>Teducas quiere conectarse a tu cuenta</h1><p>Teducas podrá crear cobros en tu nombre. El dinero de las ventas llegará a tu cuenta de Stripe.</p>
        <ul><li>Cuenta: <b>Academia Demo (simulada)</b></li><li>Modo de prueba</li></ul>
        <a class="btn" href="/oauth/authorize/ok?${new URLSearchParams({ redirect_uri: back, state: q.get('state') })}">Conectar mi cuenta</a>
        <a class="btn alt" href="${esc(back)}?${new URLSearchParams({ error: 'access_denied', state: q.get('state') })}">Cancelar</a>`));
    }
    if (p === '/oauth/authorize/ok') { const code = 'ac_sim_' + (++n); codes.set(code, 'stripe'); return go(res, `${q.get('redirect_uri')}?${new URLSearchParams({ code, scope: 'read_write', state: q.get('state') })}`); }
    if (p === '/oauth/token' && req.method === 'POST') {
      const b = new URLSearchParams(body);
      if (bearer(req) !== stripeSecret) return json(res, 401, { error: 'invalid_client', error_description: 'Clave de plataforma incorrecta' });
      if (codes.get(b.get('code')) !== 'stripe') return json(res, 400, { error: 'invalid_grant', error_description: 'Código no válido o ya usado' });
      codes.delete(b.get('code'));
      return json(res, 200, { stripe_user_id: 'acct_1SIMULADO', livemode: false, scope: 'read_write', token_type: 'bearer' });
    }
    if (p === '/oauth/deauthorize' && req.method === 'POST') return json(res, 200, { stripe_user_id: new URLSearchParams(body).get('stripe_user_id') });
    if ((m = p.match(/^\/v1\/accounts\/(acct_\w+)$/))) return json(res, 200, { id: m[1], business_profile: { name: 'Academia Demo (simulada)' }, email: 'demo@academia.test' });
    if (p === '/v1/balance') return json(res, 200, { available: [{ currency: 'usd', amount: 0 }] });
    // ---------- Stripe: Checkout ----------
    if (p === '/v1/checkout/sessions' && req.method === 'POST') {
      const b = new URLSearchParams(body);
      const id = 'cs_test_sim' + (++n);
      const sess = { id, amount: Number(b.get('line_items[0][price_data][unit_amount]')), currency: b.get('line_items[0][price_data][currency]'), name: b.get('line_items[0][price_data][product_data][name]'),
        success_url: b.get('success_url'), cancel_url: b.get('cancel_url'), metadata: { order_id: b.get('metadata[order_id]') }, account: req.headers['stripe-account'] || '',
        fee: b.get('payment_intent_data[application_fee_amount]'), paid: false };
      sessions.set(id, sess);
      return json(res, 200, { id, url: `${self}/c/stripe/${id}`, payment_status: 'unpaid' });
    }
    if ((m = p.match(/^\/v1\/checkout\/sessions\/(cs_\w+)$/))) {
      const s = sessions.get(m[1]); if (!s) return json(res, 404, { error: { message: 'No existe' } });
      return json(res, 200, { id: s.id, payment_status: s.paid ? 'paid' : 'unpaid', amount_total: s.amount, metadata: s.metadata });
    }
    if ((m = p.match(/^\/c\/stripe\/(cs_\w+)(\/pay|\/cancel)?$/))) {
      const s = sessions.get(m[1]); if (!s) return json(res, 404, {});
      if (m[2] === '/pay' && req.method === 'POST') { s.paid = true; await sendStripeWebhook(s); return go(res, s.success_url.replace('{CHECKOUT_SESSION_ID}', s.id)); }
      if (m[2] === '/cancel' && req.method === 'POST') return go(res, s.cancel_url);
      return html(res, page('stripe', 'Pagar', `<h1>Pagar</h1><div class="sum"><span>${esc(s.name)}</span><b>${(s.amount / 100).toFixed(2)} ${esc(String(s.currency).toUpperCase())}</b></div>
        <p>Tarjeta de prueba: 4242 4242 4242 4242</p>
        <form method="post" action="/c/stripe/${s.id}/pay"><button class="btn">Pagar ${(s.amount / 100).toFixed(2)}</button></form>
        <form method="post" action="/c/stripe/${s.id}/cancel"><button class="btn alt">Volver sin pagar</button></form>`));
    }
    // ---------- Square: OAuth ----------
    if (p === '/oauth2/authorize') {
      const back = `${site}/pagos/conectar/square/vuelta`;
      return html(res, page('square', 'Permitir acceso', `<h1>Teducas solicita acceso</h1><p>Teducas podrá crear enlaces de pago y consultar pedidos de tu negocio.</p>
        <ul><li>Negocio: <b>Academia Demo (simulada)</b></li><li>Permisos: ${esc(q.get('scope'))}</li></ul>
        <a class="btn" href="/oauth2/authorize/ok?${new URLSearchParams({ state: q.get('state') })}">Permitir</a>
        <a class="btn alt" href="${back}?${new URLSearchParams({ error: 'access_denied', state: q.get('state') })}">Denegar</a>`));
    }
    if (p === '/oauth2/authorize/ok') { const code = 'sq0cgp-sim' + (++n); codes.set(code, 'square'); return go(res, `${site}/pagos/conectar/square/vuelta?${new URLSearchParams({ code, response_type: 'code', state: q.get('state') })}`); }
    if (p === '/oauth2/token' && req.method === 'POST') {
      const b = JSON.parse(body || '{}');
      if (b.grant_type === 'authorization_code' && codes.get(b.code) !== 'square') return json(res, 400, { message: 'Código no válido o ya usado' });
      if (b.grant_type === 'authorization_code') codes.delete(b.code);
      if (b.grant_type === 'refresh_token' && !String(b.refresh_token).startsWith('sim_refresh_')) return json(res, 401, { message: 'Refresh token no válido' });
      const tok = 'EAAAsim' + (++n); tokens.add(tok);
      return json(res, 200, { access_token: tok, refresh_token: 'sim_refresh_' + n, expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), merchant_id: 'MLSIMULADO', token_type: 'bearer' });
    }
    if (p === '/oauth2/revoke' && req.method === 'POST') return json(res, 200, { success: true });
    if (p.startsWith('/v2/') && !tokens.has(bearer(req))) return json(res, 401, { errors: [{ detail: 'Token de acceso no válido' }] });
    if (p === '/v2/locations') return json(res, 200, { locations: [
      { id: 'LSIM1', name: 'Academia Demo · Centro', currency: 'USD', status: 'ACTIVE', business_name: 'Academia Demo (simulada)' },
      { id: 'LSIM2', name: 'Academia Demo · Online', currency: 'USD', status: 'ACTIVE', business_name: 'Academia Demo (simulada)' }] });
    if (p === '/v2/online-checkout/payment-links' && req.method === 'POST') {
      const b = JSON.parse(body);
      const id = 'SQORD' + (++n);
      const li = b.order.line_items[0];
      sqOrders.set(id, { id, reference_id: b.order.reference_id, location_id: b.order.location_id, name: li.name, amount: li.base_price_money.amount, currency: li.base_price_money.currency, redirect: b.checkout_options.redirect_url, paid: false });
      return json(res, 200, { payment_link: { id: 'pl_' + id, url: `${self}/c/square/${id}`, order_id: id } });
    }
    if ((m = p.match(/^\/v2\/orders\/(\w+)$/))) {
      const o = sqOrders.get(m[1]); if (!o) return json(res, 404, { errors: [{ detail: 'No existe' }] });
      return json(res, 200, { order: { id: o.id, reference_id: o.reference_id, state: o.paid ? 'COMPLETED' : 'OPEN', tenders: o.paid ? [{ amount_money: { amount: o.amount, currency: o.currency } }] : [], net_amount_due_money: { amount: o.paid ? 0 : o.amount, currency: o.currency } } });
    }
    if ((m = p.match(/^\/c\/square\/(\w+)(\/pay)?$/))) {
      const o = sqOrders.get(m[1]); if (!o) return json(res, 404, {});
      if (m[2] && req.method === 'POST') { o.paid = true; return go(res, o.redirect); }
      return html(res, page('square', 'Pagar', `<h1>Pagar pedido</h1><div class="sum"><span>${esc(o.name)}</span><b>${(o.amount / 100).toFixed(2)} ${esc(o.currency)}</b></div>
        <form method="post" action="/c/square/${o.id}/pay"><button class="btn">Pagar ahora</button></form><a class="btn alt" href="${esc(o.redirect)}">Volver sin pagar</a>`));
    }
    json(res, 404, { error: 'Ruta del simulador no encontrada: ' + p });
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ url: self, log, sessions, sqOrders, close: () => new Promise((r) => server.close(r)) })));
}

if (require.main === module) start().then((s) => console.log(`Simulador de Stripe y Square en ${s.url}`));
module.exports = { start };
