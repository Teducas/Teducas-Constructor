'use strict';
// Prueba de carga: lanza peticiones concurrentes contra un servidor aislado y mide latencia y rendimiento.
// Uso: npm run perf   (opcional: DURATION=10 CONCURRENCY=50)
const http = require('node:http');
const { startServer, client, strongPassword } = require('./helpers');

const DURATION = Number(process.env.DURATION || 6) * 1000;
const CONCURRENCY = Number(process.env.CONCURRENCY || 25);
const agent = new http.Agent({ keepAlive: true, maxSockets: CONCURRENCY });

function hit(base, path, headers = {}) {
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const req = http.get(base + path, { agent, headers: { 'Accept-Encoding': 'gzip, br', ...headers } }, (res) => {
      res.resume();
      res.on('end', () => resolve({ ok: res.statusCode < 400, ms: Number(process.hrtime.bigint() - t0) / 1e6 }));
    });
    req.on('error', () => resolve({ ok: false, ms: 0 }));
  });
}
async function run(base, name, path, headers) {
  const lat = []; let errors = 0;
  const end = Date.now() + DURATION;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (Date.now() < end) { const r = await hit(base, path, headers); if (r.ok) lat.push(r.ms); else errors++; }
  }));
  lat.sort((a, b) => a - b);
  const pct = (p) => lat[Math.min(lat.length - 1, Math.floor((p / 100) * lat.length))] || 0;
  return { name, requests: lat.length, rps: Math.round(lat.length / (DURATION / 1000)), p50: pct(50).toFixed(1), p95: pct(95).toFixed(1), p99: pct(99).toFixed(1), errors };
}

(async () => {
  const srv = await startServer();
  try {
    const admin = client(srv.base);
    const pw = strongPassword();
    await admin.req('POST', '/install', { form: { blogname: 'Rendimiento', login: 'admin', password: pw, email: 'perf@example.test' } });
    const c = await admin.api('POST', '/api/courses', { title: 'Curso de carga', price: 29, status: 'publish', description: '<p>' + 'Texto de prueba. '.repeat(200) + '</p>' });
    for (let i = 1; i <= 12; i++) await admin.api('POST', `/api/courses/${c.data.id}/lessons`, { title: 'Lección ' + i, duration_min: 10 });
    const token = (await admin.req('POST', '/api/auth/token', { body: { username: 'admin', password: pw } })).data.access_token;
    console.log(`\nPrueba de carga · ${CONCURRENCY} conexiones simultáneas · ${DURATION / 1000} s por escenario · Node ${process.version}\n`);
    const rows = [];
    rows.push(await run(srv.base, 'Portada (HTML)', '/'));
    rows.push(await run(srv.base, 'Catálogo de cursos', '/cursos'));
    rows.push(await run(srv.base, 'Ficha de curso (12 lecciones)', `/cursos/${c.data.slug}`));
    rows.push(await run(srv.base, 'CSS estático (comprimido)', '/assets/theme.css'));
    rows.push(await run(srv.base, 'API autenticada con JWT', '/api/me', { Authorization: `Bearer ${token}` }));
    console.log('| Escenario | Peticiones | Peticiones/s | p50 (ms) | p95 (ms) | p99 (ms) | Errores |');
    console.log('|---|---:|---:|---:|---:|---:|---:|');
    for (const r of rows) console.log(`| ${r.name} | ${r.requests} | ${r.rps} | ${r.p50} | ${r.p95} | ${r.p99} | ${r.errors} |`);
    const mem = process.memoryUsage();
    console.log(`\nMemoria del proceso de pruebas: ${Math.round(mem.rss / 1048576)} MB`);
    process.exitCode = rows.some((r) => r.errors > 0 || Number(r.p95) > 500) ? 1 : 0;
  } finally { agent.destroy(); srv.stop(); }
})();
