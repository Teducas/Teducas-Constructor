'use strict';
// Seguridad: clave maestra, cifrado en reposo (AES-256-GCM), tokens JWT (HS256),
// limitador de intentos y cabeceras HTTP de seguridad. Solo usa el módulo crypto de Node.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./db');

// ---------- Clave maestra ----------
// Prioridad: variable TEDUCAS_SECRET (64 hex o base64 de 32 bytes) → archivo data/secret.key (se crea solo).
function loadMasterKey() {
  const env = process.env.TEDUCAS_SECRET;
  if (env) {
    const buf = /^[0-9a-f]{64}$/i.test(env) ? Buffer.from(env, 'hex') : Buffer.from(env, 'base64');
    if (buf.length !== 32) throw new Error('TEDUCAS_SECRET debe tener 32 bytes (64 caracteres hex).');
    return buf;
  }
  const file = path.join(DATA_DIR, 'secret.key');
  try { const k = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex'); if (k.length === 32) return k; } catch { /* se crea abajo */ }
  const k = crypto.randomBytes(32);
  fs.writeFileSync(file, k.toString('hex'), { mode: 0o600 });
  return k;
}
const MASTER = loadMasterKey();
const subKey = (purpose) => Buffer.from(crypto.hkdfSync('sha256', MASTER, Buffer.alloc(0), Buffer.from('teducas:' + purpose), 32));
const ENC_KEY = subKey('encryption');
const JWT_KEY = subKey('jwt');

// ---------- Cifrado de secretos en reposo ----------
function encrypt(plain) {
  if (plain == null || plain === '') return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return 'enc:v1:' + Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}
function decrypt(value) {
  if (!value || !String(value).startsWith('enc:v1:')) return '';
  const raw = Buffer.from(String(value).slice(7), 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

// ---------- JWT (HS256) ----------
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const ACCESS_TTL = 15 * 60; // 15 minutos
function signJwt(payload, ttlSec = ACCESS_TTL) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iat: now, nbf: now, exp: now + ttlSec, iss: 'teducas', jti: crypto.randomBytes(8).toString('hex'), ...payload }));
  const sig = b64u(crypto.createHmac('sha256', JWT_KEY).update(`${head}.${body}`).digest());
  return `${head}.${body}.${sig}`;
}
function verifyJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  let head, body;
  try { head = JSON.parse(Buffer.from(parts[0], 'base64url')); body = JSON.parse(Buffer.from(parts[1], 'base64url')); } catch { return null; }
  if (!head || head.alg !== 'HS256' || head.typ !== 'JWT') return null; // rechaza "alg: none" y otros
  const expected = crypto.createHmac('sha256', JWT_KEY).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const now = Math.floor(Date.now() / 1000);
  if (typeof body.exp !== 'number' || body.exp < now || (body.nbf && body.nbf > now + 30) || body.iss !== 'teducas') return null;
  return body;
}

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const safeEqual = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ---------- Limitador de intentos (fuerza bruta) ----------
const buckets = new Map();
function rateLimit(key, { max = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) { b = { count: 0, reset: now + windowMs }; buckets.set(key, b); }
  return { blocked: b.count >= max, retryAfter: Math.ceil((b.reset - now) / 1000), hit() { b.count++; }, clear() { buckets.delete(key); } };
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k); }, 60_000).unref();

// ---------- Cabeceras de seguridad ----------
// Orígenes adicionales de pago (solo si se redirigen las API a un simulador local)
function extraOrigins() {
  const o = [process.env.STRIPE_API_BASE, process.env.STRIPE_CONNECT_BASE, process.env.SQUARE_API_BASE].filter(Boolean)
    .map((u) => { try { return new URL(u).origin; } catch { return ''; } }).filter(Boolean);
  return o.length ? ' ' + [...new Set(o)].join(' ') : '';
}
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' https: blob:",
  // 'self': vista previa del estudio de diseño y lienzo del constructor (mismo origen)
  "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com",
  "connect-src 'self'",
  `form-action 'self' https://checkout.stripe.com https://connect.stripe.com https://*.squareup.com https://*.squareupsandbox.com https://square.link https://checkout.square.site${extraOrigins()}`,
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');
// En desarrollo, Next.js necesita eval (recarga en caliente) y una conexión websocket
const CSP_DEV = CSP.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' 'unsafe-eval'").replace("connect-src 'self'", "connect-src 'self' ws: wss:");
function securityHeaders(secure, { dev = false } = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self)',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Content-Security-Policy': dev ? CSP_DEV : CSP,
    ...(secure ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

module.exports = { encrypt, decrypt, signJwt, verifyJwt, ACCESS_TTL, randomToken, hashToken, safeEqual, rateLimit, securityHeaders };
