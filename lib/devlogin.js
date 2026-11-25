'use strict';
// Acceso rápido por rol: entrar con un clic como cada tipo de usuario.
// SOLO funciona en desarrollo local: petición desde el propio equipo, sin HTTPS, sin proxy y sin NODE_ENV=production.
// Se puede desactivar del todo con TEDUCAS_DEV_LOGIN=0.
const crypto = require('crypto');
const D = require('./db');
const U = require('./util');

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
// Se lee al arrancar: Next.js cambia NODE_ENV a "production" al compilar las vistas, aunque estemos en local
const STARTED_IN_PRODUCTION = process.env.NODE_ENV === 'production';
function allowed(req, { tls = false } = {}) {
  if (process.env.TEDUCAS_DEV_LOGIN === '0' || STARTED_IN_PRODUCTION) return false;
  if (tls || process.env.TRUST_PROXY || process.env.PUBLIC_URL) return false;
  if (req.headers['x-forwarded-for'] || req.headers.forwarded) return false;
  return LOOPBACK.has(req.socket.remoteAddress);
}

const ROLES = [
  { role: 'administrator', login: 'demo-admin', name: 'Admin de prueba', label: 'Administrador', desc: 'Todo: contenido, cursos, ventas, pagos (Stripe/Square), diseño, equipo y configuración', to: '/admin' },
  { role: 'editor', login: 'demo-editor', name: 'Editora de prueba', label: 'Editor', desc: 'Contenido, páginas y cursos de todos. Sin pagos, equipo ni configuración', to: '/admin' },
  { role: 'author', login: 'demo-autor', name: 'Autor de prueba', label: 'Autor', desc: 'Escribe y publica sus propias publicaciones y sube archivos', to: '/admin' },
  { role: 'contributor', login: 'demo-colaborador', name: 'Colaboradora de prueba', label: 'Colaborador', desc: 'Escribe publicaciones que un editor debe revisar', to: '/admin' },
  { role: 'subscriber', login: 'demo-alumno', name: 'Alumna de prueba', label: 'Alumno', desc: 'Compra cursos, ve lecciones y su progreso en «Mi cuenta»', to: '/mi-cuenta' },
];

// Usuario de prueba de un rol (se crea si no existe; su contraseña es aleatoria e irrelevante)
function demoUser(r) {
  let u = D.get('SELECT * FROM users WHERE login = ?', r.login);
  if (!u) {
    const id = Number(D.run('INSERT INTO users(login, email, display_name, pass_hash, role, created) VALUES(?,?,?,?,?,?)',
      r.login, `${r.login}@demo.local`, r.name, D.hashPassword(crypto.randomBytes(24).toString('hex')), r.role, D.now()).lastInsertRowid);
    u = D.get('SELECT * FROM users WHERE id = ?', id);
  } else if (u.role !== r.role) D.run('UPDATE users SET role = ? WHERE id = ?', r.role, u.id);
  return u;
}

function panel(currentUser) {
  return `<section class="dev-flows" aria-label="Acceso rápido por rol">
    <div class="dev-flows-head"><span class="dev-badge">Solo en local</span><h2>Entrar por rol</h2>
    <p>${currentUser ? `Ahora estás como <b>${U.esc(currentUser.display_name || currentUser.login)}</b>. Elige otro rol para cambiar.` : 'Entra con un clic como cada tipo de usuario.'}</p></div>
    <form method="post" action="/dev-login"><div class="dev-grid">${ROLES.map((r) =>
      `<button type="submit" name="role" value="${r.role}" class="dev-btn${currentUser && currentUser.login === r.login ? ' current' : ''}"><b>${r.label}</b><span>${U.esc(r.desc)}</span></button>`).join('')}</div></form>
    <p class="dev-note">Las cuentas «demo-…» se crean solas. Este panel no aparece en un servidor público ni con HTTPS.</p></section>`;
}

module.exports = { allowed, ROLES, demoUser, panel };
