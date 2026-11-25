'use strict';
const { all, get } = require('./db');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Limpieza básica del HTML para roles sin "unfiltered_html" (autores, colaboradores)
function sanitizeHtml(html) {
  return String(html || '')
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base)\b[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action)\s*=\s*(["']?)\s*(javascript|vbscript|data:text\/html)[^"'>\s]*\2/gi, '$1="#"');
}

const stripTags = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

function makeExcerpt(post, words = 40) {
  if (post.excerpt) return post.excerpt;
  const text = stripTags(post.content).split(' ');
  return text.length > words ? text.slice(0, words).join(' ') + '…' : text.join(' ');
}

const dateFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const formatDate = (iso) => (iso ? dateFmt.format(new Date(iso)) : '');

// Saltos de línea a párrafos (para comentarios en texto plano)
function autop(text) {
  return String(text || '').trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}

// ---- Capacidades por rol ----
const ROLES = {
  administrator: { label: 'Administrador', caps: ['manage_options', 'manage_users', 'manage_payments', 'manage_courses', 'edit_others', 'publish', 'manage_terms', 'moderate_comments', 'upload', 'edit_posts', 'edit_pages', 'unfiltered_html'] },
  editor: { label: 'Editor', caps: ['manage_courses', 'edit_others', 'publish', 'manage_terms', 'moderate_comments', 'upload', 'edit_posts', 'edit_pages', 'unfiltered_html'] },
  author: { label: 'Autor', caps: ['publish', 'upload', 'edit_posts'] },
  contributor: { label: 'Colaborador', caps: ['edit_posts'] },
  subscriber: { label: 'Alumno', caps: [] },
};
const can = (user, cap) => !!user && (ROLES[user.role]?.caps || []).includes(cap);
function canEditPost(user, post) {
  if (!user || !post) return false;
  if (post.type === 'page' && !can(user, 'edit_pages')) return false;
  if (!can(user, 'edit_posts')) return false;
  return can(user, 'edit_others') || post.author_id === user.id;
}

// ---- Lecturas de contenido ----
const LIVE = "status IN ('publish','future') AND published_at <= ?";
const nowIso = () => new Date().toISOString();

function postTerms(postId, taxonomy) {
  return all(`SELECT t.* FROM terms t JOIN term_relationships r ON r.term_id = t.id WHERE r.post_id = ? AND t.taxonomy = ? ORDER BY t.name`, postId, taxonomy);
}
function mediaUrl(id) {
  if (!id) return '';
  const m = get('SELECT path FROM media WHERE id = ?', id);
  return m ? '/uploads/' + m.path : '';
}
function userById(id) {
  return get('SELECT id, login, email, display_name, bio, role, created FROM users WHERE id = ?', id);
}
function permalink(post) {
  return '/' + post.slug;
}

module.exports = { esc, sanitizeHtml, stripTags, makeExcerpt, formatDate, autop, ROLES, can, canEditPost, LIVE, nowIso, postTerms, mediaUrl, userById, permalink };
