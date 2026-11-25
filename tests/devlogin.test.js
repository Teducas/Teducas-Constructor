'use strict';
// Acceso rápido por rol: disponible en local y bloqueado fuera de él.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client, strongPassword } = require('./helpers');

let local, prod;
before(async () => {
  local = await startServer();
  prod = await startServer({ NODE_ENV: 'production' });
  for (const s of [local, prod]) await client(s.base).req('POST', '/install', { form: { blogname: 'P', login: 'admin', password: strongPassword(), email: 'a@example.test' } });
});
after(() => { local && local.stop(); prod && prod.stop(); });

test('en local, la página de acceso muestra un botón por rol y cada uno entra con ese rol', async () => {
  const c = client(local.base);
  assert.match((await c.req('GET', '/login', { noCookie: true })).text, /Entrar por rol/);
  for (const [role, to] of [['administrator', '/admin'], ['editor', '/admin'], ['author', '/admin'], ['contributor', '/admin'], ['subscriber', '/mi-cuenta']]) {
    const r = await c.req('POST', '/dev-login', { form: { role } });
    assert.equal(r.status, 302, role); assert.equal(r.headers.get('location'), to, role);
    assert.equal((await c.api('GET', '/api/me')).data.role, role, role);
  }
  assert.equal((await c.req('POST', '/dev-login', { form: { role: 'superadmin' } })).headers.get('location'), '/login', 'un rol desconocido no inicia sesión');
});
test('se rechaza si la petición viene de otra web, de un proxy o en producción', async () => {
  const c = client(local.base);
  assert.equal((await c.req('POST', '/dev-login', { form: { role: 'administrator' }, headers: { Origin: 'https://malicioso.example' } })).status, 403);
  assert.doesNotMatch((await c.req('GET', '/login', { headers: { 'X-Forwarded-For': '203.0.113.9' } })).text, /Entrar por rol/);
  assert.equal((await c.req('POST', '/dev-login', { form: { role: 'administrator' }, headers: { 'X-Forwarded-For': '203.0.113.9' } })).status, 404);
  const p = client(prod.base);
  assert.doesNotMatch((await p.req('GET', '/login')).text, /Entrar por rol/);
  assert.equal((await p.req('POST', '/dev-login', { form: { role: 'administrator' } })).status, 404);
});
