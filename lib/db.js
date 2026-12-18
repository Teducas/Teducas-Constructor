'use strict';
// Capa de datos: SQLite integrado en Node (node:sqlite), sin dependencias externas.
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
// Rutas configurables por variables de entorno (útil para pruebas y despliegues)
const DATA_DIR = path.resolve(process.env.TEDUCAS_DATA_DIR || path.join(ROOT, 'data'));
const UPLOAD_DIR = path.resolve(process.env.TEDUCAS_UPLOAD_DIR || path.join(ROOT, 'uploads'));
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'site.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'subscriber',
  created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL DEFAULT 'post',
  title TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  author_id INTEGER,
  parent_id INTEGER NOT NULL DEFAULT 0,
  menu_order INTEGER NOT NULL DEFAULT 0,
  featured_media INTEGER NOT NULL DEFAULT 0,
  comment_status TEXT NOT NULL DEFAULT 'open',
  sticky INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  modified TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_posts_type_status ON posts(type, status, published_at);
CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug);
CREATE TABLE IF NOT EXISTS terms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  taxonomy TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  parent_id INTEGER NOT NULL DEFAULT 0,
  UNIQUE(taxonomy, slug)
);
CREATE TABLE IF NOT EXISTS term_relationships (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, term_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  parent_id INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER NOT NULL DEFAULT 0,
  author_name TEXT NOT NULL DEFAULT '',
  author_email TEXT NOT NULL DEFAULT '',
  author_url TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  alt TEXT NOT NULL DEFAULT '',
  uploaded_by INTEGER,
  created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS options (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
`);

// Cursos, lecciones, matrículas, pedidos y tokens de acceso
db.exec(`
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT '',
  slug TEXT UNIQUE NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  cover_media INTEGER NOT NULL DEFAULT 0,
  price_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  level TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  author_id INTEGER,
  created TEXT NOT NULL,
  modified TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  attachment_media INTEGER NOT NULL DEFAULT 0,
  duration_min INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  is_preview INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  modified TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lessons_course ON lessons(course_id, position);
CREATE TABLE IF NOT EXISTS enrollments (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'manual',
  order_id INTEGER,
  created TEXT NOT NULL,
  PRIMARY KEY (user_id, course_id)
);
CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id)
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
  course_title TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL,
  provider_ref TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created TEXT NOT NULL,
  paid_at TEXT,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_orders_ref ON orders(provider, provider_ref);
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  family TEXT NOT NULL,
  expires INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS webhook_events (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  received TEXT NOT NULL,
  PRIMARY KEY (provider, event_id)
);
-- Solo en el servicio central «Teducas Connect»: cuentas de Stripe/Square conectadas por cada web de cliente
CREATE TABLE IF NOT EXISTS hub_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL,
  provider TEXT NOT NULL,
  account TEXT NOT NULL,
  info TEXT NOT NULL DEFAULT '',
  secret TEXT NOT NULL DEFAULT '',
  code_hash TEXT,
  code_expires INTEGER,
  token_hash TEXT UNIQUE,
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hub_links_account ON hub_links(provider, account);
`);

// Migraciones ligeras
if (!db.prepare('PRAGMA table_info(posts)').all().some((c) => c.name === 'builder')) db.exec('ALTER TABLE posts ADD COLUMN builder TEXT');

const all = (sql, ...p) => db.prepare(sql).all(...p);
const get = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);
const now = () => new Date().toISOString();

// ---- Opciones del sitio ----
const DEFAULT_OPTIONS = {
  blogname: 'Teducas',
  blogdescription: 'Aprende, crece y comparte',
  show_logo: true,
  color_scheme: 'auto', // 'auto' (según el visitante) | 'dark' | 'light'
  posts_per_page: 6,
  show_on_front: 'posts', // 'posts' | 'page'
  page_on_front: 0,
  page_for_posts: 0,
  default_comment_status: 'open',
  comment_moderation: false,
  require_name_email: true,
  accent_color: '#FCB606',
  show_sidebar: true,
  footer_text: '',
  header_layout: 'left', // 'left' | 'center'
  menu_primary: null, // null => menú automático con páginas
};

function getOption(key) {
  const row = get('SELECT value FROM options WHERE key = ?', key);
  if (!row) return DEFAULT_OPTIONS[key];
  try { return JSON.parse(row.value); } catch { return row.value; }
}
function setOption(key, value) {
  run('INSERT INTO options(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}
function getAllOptions() {
  const out = { ...DEFAULT_OPTIONS };
  for (const r of all('SELECT key, value FROM options')) {
    try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
  }
  return out;
}

// ---- Contraseñas ----
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const ref = Buffer.from(hash, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}

// ---- Slugs ----
const RESERVED = new Set(['admin', 'login', 'logout', 'install', 'api', 'uploads', 'assets', 'category', 'tag', 'author', 'feed', 'page', 'preview', 'search', 'cursos', 'registro', 'mi-cuenta', 'pago', 'webhooks', 'checkout', 'builder-frame']);
function slugify(str) {
  return String(str || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 190);
}
function uniquePostSlug(wanted, excludeId = 0) {
  let base = slugify(wanted) || 'sin-titulo';
  if (RESERVED.has(base)) base += '-2';
  let slug = base, i = 2;
  while (get("SELECT id FROM posts WHERE slug = ? AND id != ? AND status != 'trash'", slug, excludeId)) slug = `${base}-${i++}`;
  return slug;
}
function uniqueTermSlug(taxonomy, wanted, excludeId = 0) {
  const base = slugify(wanted) || 'termino';
  let slug = base, i = 2;
  while (get('SELECT id FROM terms WHERE taxonomy = ? AND slug = ? AND id != ?', taxonomy, slug, excludeId)) slug = `${base}-${i++}`;
  return slug;
}

function isInstalled() {
  return !!get('SELECT id FROM users LIMIT 1');
}

// Contenido inicial al instalar (como "¡Bienvenido a Teducas!" de un CMS recién instalado)
function install({ blogname, login, email, password }) {
  const t = now();
  setOption('blogname', blogname || DEFAULT_OPTIONS.blogname);
  const u = run('INSERT INTO users(login, email, display_name, pass_hash, role, created) VALUES(?,?,?,?,?,?)',
    login, email || '', login, hashPassword(password), 'administrator', t);
  const uid = Number(u.lastInsertRowid);
  const cat = run("INSERT INTO terms(taxonomy, name, slug) VALUES('category', 'General', 'general')");
  const post = run(`INSERT INTO posts(type, title, slug, content, status, author_id, created, modified, published_at)
    VALUES('post', ?, 'bienvenido-a-teducas', ?, 'publish', ?, ?, ?, ?)`,
    '¡Bienvenido a Teducas!',
    '<p>Te damos la bienvenida a Teducas. Esta es tu primera publicación. Edítala o bórrala, ¡y comienza a escribir!</p>',
    uid, t, t, t);
  const pid = Number(post.lastInsertRowid);
  run('INSERT INTO term_relationships(post_id, term_id) VALUES(?, ?)', pid, Number(cat.lastInsertRowid));
  run(`INSERT INTO comments(post_id, author_name, author_email, content, status, created)
    VALUES(?, 'Equipo Teducas', 'comentarista@example.com', ?, 'approved', ?)`,
    pid, 'Hola, esto es un comentario. Para empezar a moderar, editar y borrar comentarios, visita la pantalla de Comentarios en el escritorio.', t);
  run(`INSERT INTO posts(type, title, slug, content, status, author_id, created, modified, published_at)
    VALUES('page', 'Sobre nosotros', 'sobre-nosotros', ?, 'publish', ?, ?, ?, ?)`,
    '<p>Esta es una página de ejemplo. Es diferente de una publicación del blog porque permanecerá fija en un lugar y se mostrará en la navegación de tu sitio.</p><h2>Algo sobre ti</h2><p>Puedes contar quién eres, qué haces y por qué existe este sitio.</p>',
    uid, t, t, t);
  return uid;
}

module.exports = {
  db, all, get, run, now, ROOT, UPLOAD_DIR, DATA_DIR,
  getOption, setOption, getAllOptions, DEFAULT_OPTIONS,
  hashPassword, verifyPassword, slugify, uniquePostSlug, uniqueTermSlug,
  isInstalled, install,
};
