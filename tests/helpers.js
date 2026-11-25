'use strict';
// Arranca un servidor de Teducas aislado (base de datos temporal) para las pruebas.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

async function startServer(extraEnv = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teducas-test-'));
  const port = Number(extraEnv.PORT) || 18000 + Math.floor(Math.random() * 2000);
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port), TEDUCAS_DATA_DIR: path.join(dir, 'data'), TEDUCAS_UPLOAD_DIR: path.join(dir, 'uploads'), PUBLIC_URL: '', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try { await fetch(base + '/favicon.ico'); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  const stop = () => { proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows puede tardar en liberar el archivo */ } };
  return { base, dir, dbPath: path.join(dir, 'data', 'site.db'), stop, log: () => log };
}

function client(base) {
  const jar = {};
  async function req(method, p, { body, form, headers = {}, auth, noCookie } = {}) {
    const h = { ...headers };
    if (!noCookie && Object.keys(jar).length) h.Cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (auth) h.Authorization = `Bearer ${auth}`;
    let payload;
    if (form) { payload = new URLSearchParams(form).toString(); h['Content-Type'] = 'application/x-www-form-urlencoded'; }
    else if (body !== undefined) { payload = typeof body === 'string' ? body : JSON.stringify(body); h['Content-Type'] = h['Content-Type'] || 'application/json'; }
    const res = await fetch(base + p, { method, headers: h, body: payload, redirect: 'manual' });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair, ...attrs] = c.split(';'); const [k, v] = pair.split('=');
      if (attrs.some((a) => /max-age=0/i.test(a))) delete jar[k.trim()]; else jar[k.trim()] = v;
    }
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = null; }
    return { status: res.status, headers: res.headers, text, data };
  }
  return { req, jar, api: (m, p, body) => req(m, p, { body, headers: { 'X-Prensa': '1' } }) };
}

const strongPassword = () => 'T3st-' + crypto.randomBytes(12).toString('base64url');
module.exports = { startServer, client, strongPassword };
