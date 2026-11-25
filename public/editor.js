'use strict';
/* Teducas — editor de bloques (usa las utilidades globales de admin.js) */

const BLOCK_TYPES = {
  paragraph: { label: 'Párrafo', icon: 'paragraph', desc: 'Comienza con el bloque de construcción de toda narrativa.', keywords: 'texto parrafo p' },
  heading: { label: 'Encabezado', icon: 'heading', desc: 'Introduce nuevas secciones y organiza el contenido.', keywords: 'titulo h2 h3 h4 encabezado' },
  list: { label: 'Lista', icon: 'list', desc: 'Crea una lista con viñetas o numerada.', keywords: 'lista viñetas numerada ul ol' },
  quote: { label: 'Cita', icon: 'quote', desc: 'Da un énfasis visual especial a un texto citado.', keywords: 'cita blockquote' },
  image: { label: 'Imagen', icon: 'image', desc: 'Inserta una imagen para hacer una declaración visual.', keywords: 'imagen foto img' },
  button: { label: 'Botón', icon: 'button', desc: 'Invita a los visitantes a actuar con un enlace con estilo de botón.', keywords: 'boton enlace cta' },
  code: { label: 'Código', icon: 'code', desc: 'Muestra fragmentos de código respetando el espaciado.', keywords: 'codigo pre' },
  separator: { label: 'Separador', icon: 'separator', desc: 'Crea un salto entre ideas o secciones con un separador horizontal.', keywords: 'separador hr linea' },
  html: { label: 'HTML personalizado', icon: 'html', desc: 'Añade HTML personalizado y previsualízalo mientras editas.', keywords: 'html codigo' },
};
const TEXT_TYPES = ['paragraph', 'heading', 'list', 'quote', 'code'];
const uid = () => Math.random().toString(36).slice(2, 10);

function newBlock(type, extra = {}) {
  const b = { id: uid(), type, html: '' };
  if (type === 'heading') b.level = 2;
  if (type === 'list') { b.ordered = false; b.html = '<li></li>'; }
  if (type === 'code') b.text = '';
  if (type === 'button') { b.text = ''; b.url = ''; }
  return Object.assign(b, extra);
}

// ---------- HTML <-> bloques ----------
const alignOf = (el) => { const m = (el.getAttribute('class') || '').match(/has-text-align-(left|center|right)/); return m ? m[1] : (el.style && el.style.textAlign) || ''; };
const alignCls = (a) => (a && a !== 'left' ? ` class="has-text-align-${a}"` : '');

function parseBlocks(html) {
  const t = document.createElement('template');
  t.innerHTML = html || '';
  const blocks = [];
  for (const n of [...t.content.childNodes]) {
    if (n.nodeType === 3) { if (n.textContent.trim()) blocks.push(newBlock('paragraph', { html: esc(n.textContent.trim()) })); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    const onlyImg = n.children.length === 1 && n.querySelector(':scope > img') && !n.textContent.trim();
    if ((tag === 'FIGURE' && n.querySelector('img')) || tag === 'IMG' || (tag === 'P' && onlyImg)) {
      const img = tag === 'IMG' ? n : n.querySelector('img');
      const cap = n.querySelector && n.querySelector('figcaption');
      const al = (n.getAttribute('class') || '').match(/align-(center|left|right|wide)/);
      blocks.push(newBlock('image', { src: img.getAttribute('src') || '', alt: img.getAttribute('alt') || '', caption: cap ? cap.innerHTML : '', align: al ? al[1] : '' }));
    } else if (tag === 'P') blocks.push(newBlock('paragraph', { html: n.innerHTML, align: alignOf(n) }));
    else if (/^H[1-6]$/.test(tag)) blocks.push(newBlock('heading', { html: n.innerHTML, level: Math.min(6, Math.max(2, Number(tag[1]))), align: alignOf(n) }));
    else if (tag === 'UL' || tag === 'OL') blocks.push(newBlock('list', { html: n.innerHTML.trim(), ordered: tag === 'OL' }));
    else if (tag === 'BLOCKQUOTE') {
      const cite = n.querySelector('cite'); const citeHtml = cite ? cite.innerHTML : ''; if (cite) cite.remove();
      const ps = n.querySelectorAll('p');
      blocks.push(newBlock('quote', { html: ps.length ? [...ps].map((p) => p.innerHTML).join('<br>') : n.innerHTML.trim(), cite: citeHtml }));
    } else if (tag === 'PRE') blocks.push(newBlock('code', { text: n.textContent }));
    else if (tag === 'HR') blocks.push(newBlock('separator'));
    else if (tag === 'DIV' && n.classList.contains('wp-button') && n.querySelector('a')) {
      const a = n.querySelector('a');
      blocks.push(newBlock('button', { text: a.innerHTML, url: a.getAttribute('href') || '', align: alignOf(n) }));
    } else blocks.push(newBlock('html', { html: n.outerHTML }));
  }
  return blocks;
}

function serializeBlocks(blocks) {
  const empty = (h) => !String(h || '').replace(/<br\s*\/?>/g, '').replace(/&nbsp;/g, '').trim();
  return blocks.map((b) => {
    switch (b.type) {
      case 'paragraph': return empty(b.html) ? '' : `<p${alignCls(b.align)}>${b.html}</p>`;
      case 'heading': return empty(b.html) ? '' : `<h${b.level}${alignCls(b.align)}>${b.html}</h${b.level}>`;
      case 'list': { const tag = b.ordered ? 'ol' : 'ul'; return empty(b.html.replace(/<\/?li>/g, '')) ? '' : `<${tag}>${b.html}</${tag}>`; }
      case 'quote': return empty(b.html) ? '' : `<blockquote><p>${b.html}</p>${empty(b.cite) ? '' : `<cite>${b.cite}</cite>`}</blockquote>`;
      case 'image': return b.src ? `<figure class="wp-image${b.align ? ' align-' + b.align : ''}"><img src="${esc(b.src)}" alt="${esc(b.alt || '')}">${empty(b.caption) ? '' : `<figcaption>${b.caption}</figcaption>`}</figure>` : '';
      case 'code': return b.text ? `<pre><code>${esc(b.text)}</code></pre>` : '';
      case 'separator': return '<hr>';
      case 'button': return empty(b.text) ? '' : `<div class="wp-button${b.align && b.align !== 'left' ? ' has-text-align-' + b.align : ''}"><a href="${esc(b.url || '#')}">${b.text}</a></div>`;
      case 'html': return b.html || '';
      default: return '';
    }
  }).filter(Boolean).join('\n\n');
}

// Limpia HTML pegado desde otras webs/procesadores de texto
function cleanPasted(html) {
  const t = document.createElement('template'); t.innerHTML = html;
  const ALLOWED = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'A', 'STRONG', 'B', 'EM', 'I', 'S', 'BR', 'IMG', 'FIGURE', 'FIGCAPTION', 'HR', 'SUB', 'SUP']);
  const walk = (node) => {
    for (const el of [...node.children]) {
      walk(el);
      if (!ALLOWED.has(el.tagName)) { if (['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE'].includes(el.tagName)) el.remove(); else el.replaceWith(...el.childNodes); continue; }
      for (const a of [...el.attributes]) if (!(el.tagName === 'A' && a.name === 'href') && !(el.tagName === 'IMG' && (a.name === 'src' || a.name === 'alt'))) el.removeAttribute(a.name);
      if (el.tagName === 'A' && /^\s*javascript:/i.test(el.getAttribute('href') || '')) el.removeAttribute('href');
    }
  };
  walk(t.content);
  // Envolver texto/inline sueltos en párrafos
  const out = document.createElement('div'); let p = null;
  for (const n of [...t.content.childNodes]) {
    const isBlock = n.nodeType === 1 && /^(P|H\d|UL|OL|BLOCKQUOTE|PRE|FIGURE|HR)$/.test(n.tagName);
    if (isBlock) { p = null; out.append(n); } else if (n.nodeType === 3 && !n.textContent.trim() && !p) continue;
    else { if (!p) { p = document.createElement('p'); out.append(p); } p.append(n); }
  }
  return out.innerHTML;
}

// ---------- utilidades de cursor ----------
function caretOffset(el) {
  const s = getSelection(); if (!s.rangeCount) return -1;
  const r = s.getRangeAt(0); if (!el.contains(r.startContainer)) return -1;
  const pre = r.cloneRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length;
}
function caretAtEnd(el) {
  const s = getSelection(); if (!s.rangeCount) return false;
  const r = s.getRangeAt(0); if (!el.contains(r.endContainer)) return false;
  const post = r.cloneRange(); post.selectNodeContents(el); post.setStart(r.endContainer, r.endOffset);
  return post.toString().length === 0 && !post.cloneContents().querySelector?.('img');
}
function placeCaret(el, where = 'end') {
  el.focus();
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(where === 'start');
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function extractAfterCaret(el) {
  const s = getSelection(); if (!s.rangeCount) return '';
  const r = s.getRangeAt(0); r.deleteContents();
  const after = document.createRange(); after.setStart(r.endContainer, r.endOffset); after.setEnd(el, el.childNodes.length);
  const d = document.createElement('div'); d.append(after.extractContents());
  return !d.textContent.trim() && !d.querySelector('img') ? '' : d.innerHTML;
}

// ================= vista del editor =================
async function Editor(type, id) {
  const isPage = type === 'page';
  document.body.classList.add('fullscreen');
  const root = mount('editor');
  const [post, cats, users, pages, tagList] = await Promise.all([
    id ? api('GET', '/api/posts/' + id) : null,
    isPage ? [] : api('GET', '/api/terms?taxonomy=category'),
    can('edit_others') ? api('GET', '/api/users') : [],
    isPage ? api('GET', '/api/posts?type=page&per_page=100').then((r) => r.items) : [],
    isPage ? [] : api('GET', '/api/terms?taxonomy=post_tag'),
  ]);
  if (post && post.builder) { location.replace(`#/builder/${post.id}`); return null; }
  const L = isPage ? { one: 'página', One: 'Página', list: '#/pages' } : { one: 'publicación', One: 'Publicación', list: '#/posts' };
  const S = {
    id: post?.id || null, title: post?.title || '', status: post?.status || 'draft', slug: post?.slug || '', link: post?.link || '',
    excerpt: post?.excerpt || '', categories: post ? post.categories.map((c) => c.id) : [], tags: post ? post.tags.map((t) => t.name) : [],
    featured_media: post?.featured_media || 0, featured_url: post?.featured_url || '',
    comment_status: post?.comment_status || (isPage ? 'closed' : ME.site.default_comment_status || 'open'),
    sticky: !!post?.sticky, published_at: post && post.status !== 'draft' && post.status !== 'pending' ? post.published_at : null,
    parent_id: post?.parent_id || 0, menu_order: post?.menu_order || 0, author_id: post?.author_id || ME.id,
    visibility: post?.status === 'private' ? 'private' : 'public',
  };
  if (post && (post.status === 'draft' || post.status === 'pending') && post.published_at && new Date(post.published_at) > new Date()) S.published_at = post.published_at;
  let blocks = parseBlocks(post?.content || '');
  if (!blocks.length) blocks = [newBlock('paragraph')];
  let selected = null; let mode = 'visual'; let saving = false; let sideTab = 'doc';
  const sidebarOpen = () => store.get('editor-sidebar') !== '0' && innerWidth > 780;
  const serialize = () => (mode === 'code' ? $('.code-editor', root).value : serializeBlocks(blocks));
  const docState = () => JSON.stringify({ t: S.title, c: serialize(), s: [S.slug, S.excerpt, S.categories, S.tags, S.featured_media, S.comment_status, S.sticky, S.published_at, S.parent_id, S.menu_order, S.author_id, S.visibility] });
  let savedState = docState();
  const isDirty = () => docState() !== savedState;
  const isPublished = () => ['publish', 'future', 'private'].includes(S.status);

  root.innerHTML = `
  <header class="editor-header">
    <div class="eh-left">
      <a class="editor-logo" href="${L.list}" title="Volver a ${isPage ? 'páginas' : 'publicaciones'}"><span class="brand-mark"></span></a>
      <button class="icon-btn primary-plus" data-inserter title="Añadir bloque">${icon('plus')}</button>
      <button class="icon-btn" data-undo title="Deshacer (Ctrl+Z)" disabled>${icon('undo')}</button>
      <button class="icon-btn" data-redo title="Rehacer (Ctrl+Shift+Z)" disabled>${icon('redo')}</button>
    </div>
    <div class="eh-center"><span class="eh-doc-title"></span></div>
    <div class="eh-right">
      <span class="save-state"></span>
      <button class="button-link" data-save-draft></button>
      <button class="button" data-preview>Vista previa</button>
      <button class="button button-primary" data-primary></button>
      <button class="icon-btn" data-toggle-sidebar title="Ajustes">${icon('sidebar')}</button>
      <div class="dropdown"><button class="icon-btn" data-more title="Opciones">${icon('more')}</button>
        <div class="dropdown-menu" hidden>
          <button data-mode>Editor de código</button>
          <button data-copy-all>Copiar todo el contenido</button>
          <button data-shortcuts>Atajos de teclado</button>
          <hr><button class="danger" data-trash-post ${S.id ? '' : 'hidden'}>Enviar a la papelera</button>
        </div></div>
    </div>
  </header>
  <div class="editor-body">
    <div class="editor-canvas">
      <div class="editor-inner">
        <textarea class="editor-title" rows="1" placeholder="Añade un título" aria-label="Añadir título">${esc(S.title)}</textarea>
        <div class="blocks" aria-label="Contenido"></div>
        <textarea class="code-editor" hidden spellcheck="false" aria-label="Editor de código HTML"></textarea>
        <button class="block-appender" data-append aria-label="Añadir bloque">${icon('plus')}<span>Escribe / para elegir un bloque</span></button>
        <div class="block-toolbar" hidden></div>
      </div>
    </div>
    <aside class="editor-sidebar" ${sidebarOpen() ? '' : 'hidden'}>
      <div class="es-tabs"><button data-tab="doc" class="active">${L.One}</button><button data-tab="block">Bloque</button><button class="icon-btn" data-toggle-sidebar aria-label="Cerrar ajustes">${icon('close')}</button></div>
      <div class="es-body"></div>
    </aside>
  </div>
  <div class="popover inserter" hidden></div>`;

  const blocksEl = $('.blocks', root); const titleEl = $('.editor-title', root); const toolbar = $('.block-toolbar', root);
  const inserterEl = $('.inserter', root); const sidebar = $('.editor-sidebar', root); const sideBody = $('.es-body', root);
  const byId = (bid) => blocks.find((b) => b.id === bid);
  const idx = (b) => blocks.indexOf(b);
  const blockOf = (el) => { const w = el && el.closest && el.closest('.block'); return w ? byId(w.dataset.id) : null; };
  const wrapOf = (b) => blocksEl.querySelector(`.block[data-id="${b.id}"]`);
  const autosize = () => { titleEl.style.height = 'auto'; titleEl.style.height = titleEl.scrollHeight + 'px'; };

  // ---------- historial (deshacer/rehacer) ----------
  const snap = () => JSON.stringify({ title: S.title, blocks });
  let hist = [snap()]; let hi = 0;
  const pushHist = debounce(() => { const s = snap(); if (s !== hist[hi]) { hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 100) hist.shift(); hi = hist.length - 1; } updateHeader(); }, 450);
  function restore(s) { const o = JSON.parse(s); S.title = o.title; blocks = o.blocks; titleEl.value = S.title; autosize(); render(); changed(false); }
  function undo() { const s = snap(); if (s !== hist[hi]) { hist = hist.slice(0, hi + 1); hist.push(s); hi = hist.length - 1; } if (hi > 0) { hi--; restore(hist[hi]); } }
  function redo() { if (hi < hist.length - 1) { hi++; restore(hist[hi]); } }

  function changed(record = true) { if (record) pushHist(); updateHeader(); }

  // ---------- render de bloques ----------
  function blockHtml(b) {
    const al = b.align ? ` style="text-align:${b.align}"` : '';
    switch (b.type) {
      case 'paragraph': return `<p class="rt" contenteditable="true" data-ph="Escribe / para elegir un bloque"${al}>${b.html}</p>`;
      case 'heading': return `<h${b.level} class="rt" contenteditable="true" data-ph="Encabezado"${al}>${b.html}</h${b.level}>`;
      case 'list': { const tag = b.ordered ? 'ol' : 'ul'; return `<${tag} class="rt" contenteditable="true">${b.html || '<li></li>'}</${tag}>`; }
      case 'quote': return `<blockquote><p class="rt" contenteditable="true" data-ph="Añadir cita">${b.html}</p><cite class="rt" contenteditable="true" data-field="cite" data-ph="Añadir autor de la cita">${b.cite || ''}</cite></blockquote>`;
      case 'image': return b.src
        ? `<figure class="${b.align ? 'align-' + b.align : ''}"><img src="${esc(b.src)}" alt="${esc(b.alt || '')}" draggable="false"><figcaption class="rt" contenteditable="true" data-field="caption" data-ph="Añade un pie de foto">${b.caption || ''}</figcaption></figure>`
        : `<div class="block-placeholder" data-drop-image><div class="bp-head">${icon('image')}<b>Imagen</b></div><p>Sube una imagen, elige una de tu biblioteca de medios o añade una con una URL. También puedes arrastrarla aquí.</p>
           <div class="bp-actions"><label class="button button-primary">Subir<input type="file" accept="image/*" hidden data-img-file></label><button class="button" data-img-library>Biblioteca</button><button class="button-link" data-img-url>Insertar desde URL</button></div></div>`;
      case 'code': return `<pre class="code-edit" contenteditable="plaintext-only" spellcheck="false" data-ph="Escribe código…">${esc(b.text || '')}</pre>`;
      case 'separator': return '<hr>';
      case 'button': return `<div class="btn-wrap"${al}><span class="rt btn-text" contenteditable="true" data-field="text" data-ph="Añadir texto…">${b.text || ''}</span></div>`;
      case 'html': return `<div class="html-block"><div class="html-label">HTML</div><textarea class="html-edit" spellcheck="false" placeholder="Escribe HTML…" rows="4">${esc(b.html)}</textarea></div>`;
      default: return '';
    }
  }
  function render() {
    blocksEl.innerHTML = blocks.map((b) => `<div class="block block-${b.type}${b.id === selected ? ' is-selected' : ''}" data-id="${b.id}" tabindex="-1" aria-label="Bloque: ${BLOCK_TYPES[b.type].label}">${blockHtml(b)}</div>`).join('');
    $$('.html-edit', blocksEl).forEach((t) => { t.style.height = 'auto'; t.style.height = Math.max(90, t.scrollHeight) + 'px'; });
    if (!byId(selected)) selected = null;
    positionToolbar();
  }
  function editableOf(b, where) {
    const w = wrapOf(b); if (!w) return null;
    const els = $$('.rt, .code-edit, .html-edit', w);
    return where === 'end' && b.type !== 'quote' ? els[els.length - 1] || null : els[0] || null;
  }
  function focusBlock(b, where = 'end') {
    select(b.id);
    const el = editableOf(b, where);
    if (!el) { const w = wrapOf(b); w && w.focus(); return; }
    if (el.tagName === 'TEXTAREA') { el.focus(); return; }
    placeCaret(el, where);
  }
  function select(bid) {
    if (selected === bid) { positionToolbar(); return; }
    selected = bid;
    $$('.block', blocksEl).forEach((w) => w.classList.toggle('is-selected', w.dataset.id === bid));
    positionToolbar();
    if (sideTab === 'block' || bid) renderSidebar();
  }
  function insertAt(i, b, focusWhere = 'start') {
    blocks.splice(i, 0, b); selected = b.id; render(); changed();
    if (focusWhere) focusBlock(b, focusWhere);
    renderSidebar();
  }
  const insertAfter = (ref, b, focusWhere) => insertAt(ref ? idx(ref) + 1 : blocks.length, b, focusWhere);
  function removeBlock(b, focusPrev = true) {
    const i = idx(b); if (i < 0) return;
    blocks.splice(i, 1);
    if (!blocks.length) blocks.push(newBlock('paragraph'));
    const target = blocks[Math.max(0, i - 1)];
    selected = target.id; render(); changed();
    if (focusPrev) focusBlock(target, 'end');
    renderSidebar();
  }
  function replaceBlock(b, nb, where = 'end') { blocks[idx(b)] = nb; selected = nb.id; render(); changed(); focusBlock(nb, where); renderSidebar(); }

  function transform(b, to, opts = {}) {
    if (b.type === to && !opts.level) return;
    let html = b.html;
    if (b.type === 'list') html = [...new DOMParser().parseFromString(`<ul>${b.html}</ul>`, 'text/html').querySelectorAll('li')].map((li) => li.innerHTML).filter((x) => x.trim()).join('<br>');
    if (b.type === 'code') html = esc(b.text || '').replace(/\n/g, '<br>');
    const nb = newBlock(to, { id: b.id });
    if (to === 'list') nb.html = html ? html.split(/<br\s*\/?>/).map((x) => `<li>${x}</li>`).join('') : '<li></li>';
    else if (to === 'code') { const d = document.createElement('div'); d.innerHTML = html.replace(/<br\s*\/?>/g, '\n'); nb.text = d.textContent; }
    else if (to === 'button') nb.text = html;
    else nb.html = html;
    if (opts.level) nb.level = opts.level;
    if (opts.ordered !== undefined) nb.ordered = opts.ordered;
    replaceBlock(b, nb);
  }

  // ---------- barra de herramientas del bloque ----------
  function positionToolbar() {
    const b = byId(selected); const w = b && wrapOf(b);
    if (!b || !w || mode === 'code') { toolbar.hidden = true; return; }
    const rich = w.querySelector('.rt');
    const parts = [];
    parts.push(`<div class="tb-group"><button class="tb-btn tb-type" data-tb="transform" title="Cambiar tipo de bloque">${icon(BLOCK_TYPES[b.type].icon)}</button>
      <span class="tb-mover"><button class="tb-btn sm" data-tb="up" title="Mover arriba" ${idx(b) === 0 ? 'disabled' : ''}>${icon('up')}</button><button class="tb-btn sm" data-tb="down" title="Mover abajo" ${idx(b) === blocks.length - 1 ? 'disabled' : ''}>${icon('down')}</button></span></div>`);
    if (b.type === 'heading') parts.push(`<div class="tb-group">${[2, 3, 4].map((l) => `<button class="tb-btn txt${b.level === l ? ' active' : ''}" data-tb="level" data-v="${l}" title="Encabezado ${l}">H${l}</button>`).join('')}</div>`);
    if (b.type === 'list') parts.push(`<div class="tb-group"><button class="tb-btn txt${!b.ordered ? ' active' : ''}" data-tb="ordered" data-v="0" title="Lista sin ordenar">• —</button><button class="tb-btn txt${b.ordered ? ' active' : ''}" data-tb="ordered" data-v="1" title="Lista ordenada">1.</button></div>`);
    if (['paragraph', 'heading', 'button'].includes(b.type)) parts.push(`<div class="tb-group">${[['left', '⯇'], ['center', '≡'], ['right', '⯈']].map(([a]) => `<button class="tb-btn txt${(b.align || 'left') === a ? ' active' : ''}" data-tb="align" data-v="${a}" title="Alinear ${a === 'left' ? 'a la izquierda' : a === 'center' ? 'al centro' : 'a la derecha'}">${a === 'left' ? '⇤' : a === 'center' ? '↔' : '⇥'}</button>`).join('')}</div>`);
    if (b.type === 'image' && b.src) parts.push(`<div class="tb-group"><button class="tb-btn txt" data-tb="img-replace">Reemplazar</button></div>`);
    if (b.type === 'button') parts.push(`<div class="tb-group"><button class="tb-btn${b.url ? ' active' : ''}" data-tb="btn-link" title="Enlace del botón">${icon('link')}</button></div>`);
    if (rich) parts.push(`<div class="tb-group"><button class="tb-btn txt" data-tb="bold" title="Negrita (Ctrl+B)"><b>B</b></button><button class="tb-btn txt" data-tb="italic" title="Cursiva (Ctrl+I)"><i>I</i></button>${b.type !== 'button' ? `<button class="tb-btn" data-tb="link" title="Enlace (Ctrl+K)">${icon('link')}</button>` : ''}<button class="tb-btn txt" data-tb="strike" title="Tachado"><s>S</s></button></div>`);
    parts.push(`<div class="tb-group"><button class="tb-btn" data-tb="menu" title="Opciones">${icon('more')}</button></div>`);
    toolbar.innerHTML = parts.join('');
    toolbar.hidden = false;
    const top = w.offsetTop - toolbar.offsetHeight - 6;
    toolbar.style.top = Math.max(top, w.offsetTop - 50) + 'px';
    toolbar.style.left = w.offsetLeft + 'px';
  }
  toolbar.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  function makeLink() {
    const s = getSelection();
    const existing = s.anchorNode && s.anchorNode.parentElement && s.anchorNode.parentElement.closest('a');
    if (existing) { if (confirm('¿Quitar el enlace?')) { document.execCommand('unlink'); syncFromDom(); } return; }
    if (s.isCollapsed) return toast('Selecciona primero el texto que quieres enlazar.', 'info', 2500);
    const range = s.getRangeAt(0);
    const url = prompt('Pega o escribe una URL', 'https://');
    if (!url || url === 'https://') return;
    s.removeAllRanges(); s.addRange(range);
    document.execCommand('createLink', false, /^(https?:|mailto:|\/|#)/i.test(url) ? url : 'https://' + url);
    syncFromDom();
  }
  function syncFromDom() {
    const b = byId(selected); const w = b && wrapOf(b); if (!w) return;
    $$('.rt', w).forEach((el) => { b[el.dataset.field || 'html'] = el.innerHTML === '<br>' ? '' : el.innerHTML; });
    changed();
  }
  toolbar.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tb]'); if (!t) return;
    const b = byId(selected); if (!b) return;
    const a = t.dataset.tb; const i = idx(b);
    if (a === 'up' && i > 0) { [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]]; render(); changed(); focusBlock(b); }
    else if (a === 'down' && i < blocks.length - 1) { [blocks[i + 1], blocks[i]] = [blocks[i], blocks[i + 1]]; render(); changed(); focusBlock(b); }
    else if (a === 'level') { b.level = Number(t.dataset.v); render(); changed(); focusBlock(b); }
    else if (a === 'ordered') { b.ordered = t.dataset.v === '1'; render(); changed(); focusBlock(b); }
    else if (a === 'align') { b.align = t.dataset.v === 'left' ? '' : t.dataset.v; render(); changed(); focusBlock(b); }
    else if (a === 'bold' || a === 'italic') { document.execCommand(a); syncFromDom(); }
    else if (a === 'strike') { document.execCommand('strikeThrough'); syncFromDom(); }
    else if (a === 'link') makeLink();
    else if (a === 'btn-link') { const u = prompt('URL del botón', b.url || 'https://'); if (u !== null) { b.url = u; changed(); positionToolbar(); renderSidebar(); } }
    else if (a === 'img-replace') pickImage(b);
    else if (a === 'transform') openTransform(t, b);
    else if (a === 'menu') openBlockMenu(t, b);
  });

  function popMenu(anchor, html, onClick) {
    closePops();
    const m = document.createElement('div');
    m.className = 'popover menu-pop'; m.innerHTML = html;
    root.append(m);
    const r = anchor.getBoundingClientRect();
    m.style.top = r.bottom + 4 + 'px'; m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px';
    m.addEventListener('mousedown', (e) => e.preventDefault());
    m.addEventListener('click', (e) => { const x = e.target.closest('[data-v]'); if (x) { m.remove(); onClick(x.dataset.v); } });
  }
  const closePops = () => { $$('.menu-pop', root).forEach((m) => m.remove()); inserterEl.hidden = true; slash = null; $$('.dropdown-menu', root).forEach((d) => (d.hidden = true)); };
  function openTransform(anchor, b) {
    const opts = TEXT_TYPES.includes(b.type) || b.type === 'button' ? [...TEXT_TYPES, 'button'].filter((t) => t !== b.type) : [];
    popMenu(anchor, `<div class="pop-title">Transformar en</div>${opts.map((t) => `<button data-v="${t}">${icon(BLOCK_TYPES[t].icon)} ${BLOCK_TYPES[t].label}</button>`).join('') || '<p class="muted">No hay transformaciones disponibles.</p>'}`, (v) => transform(b, v));
  }
  function openBlockMenu(anchor, b) {
    popMenu(anchor, `<button data-v="dup">Duplicar</button><button data-v="before">Añadir antes</button><button data-v="after">Añadir después</button>${b.type !== 'html' ? '<button data-v="html">Editar como HTML</button>' : ''}<hr><button data-v="del" class="danger">Eliminar bloque</button>`, (v) => {
      if (v === 'dup') insertAfter(b, { ...JSON.parse(JSON.stringify(b)), id: uid() }, 'end');
      else if (v === 'before') insertAt(idx(b), newBlock('paragraph'));
      else if (v === 'after') insertAfter(b, newBlock('paragraph'));
      else if (v === 'html') replaceBlock(b, newBlock('html', { id: b.id, html: serializeBlocks([b]) }));
      else if (v === 'del') removeBlock(b);
    });
  }

  // ---------- insertador y comando "/" ----------
  let slash = null; let insIndex = 0;
  function openInserter(anchorRect, { filter = '', onPick }) {
    const q = filter.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const list = Object.entries(BLOCK_TYPES).filter(([k, v]) => !q || (v.label.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + ' ' + v.keywords + ' ' + k).includes(q));
    insIndex = Math.min(insIndex, Math.max(0, list.length - 1));
    inserterEl.innerHTML = `${slash ? '' : '<input class="ins-search" placeholder="Buscar un bloque" aria-label="Buscar bloques">'}
      <div class="ins-grid">${list.map(([k, v], i) => `<button data-type="${k}" class="${slash && i === insIndex ? 'active' : ''}" title="${esc(v.desc)}">${icon(v.icon)}<span>${v.label}</span></button>`).join('') || '<p class="muted">No se han encontrado resultados.</p>'}</div>`;
    inserterEl.hidden = false;
    inserterEl._pick = onPick; inserterEl._list = list.map(([k]) => k);
    const top = Math.min(anchorRect.bottom + 6, innerHeight - inserterEl.offsetHeight - 10);
    inserterEl.style.top = Math.max(60, top) + 'px';
    inserterEl.style.left = Math.max(8, Math.min(anchorRect.left, innerWidth - inserterEl.offsetWidth - 8)) + 'px';
    const s = $('.ins-search', inserterEl);
    if (s) { s.value = filter; s.focus(); s.oninput = () => openInserter(anchorRect, { filter: s.value, onPick }); s.selectionStart = s.value.length; }
  }
  inserterEl.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  inserterEl.addEventListener('click', (e) => { const t = e.target.closest('[data-type]'); if (t) { const pick = inserterEl._pick; closePops(); pick(t.dataset.type); } });
  inserterEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); if (e.key === 'Enter' && inserterEl._list.length) { e.preventDefault(); const pick = inserterEl._pick; const t = inserterEl._list[0]; closePops(); pick(t); } });

  const createBlock = (type) => {
    const nb = newBlock(type);
    return nb;
  };
  function insertNew(type, after) {
    const ref = after || byId(selected);
    const nb = createBlock(type);
    // Si el bloque actual es un párrafo vacío, se reemplaza
    if (ref && ref.type === 'paragraph' && !ref.html.trim()) replaceBlock(ref, { ...nb, id: nb.id }, 'start');
    else insertAfter(ref || blocks[blocks.length - 1], nb, 'start');
    if (type === 'image') { const w = wrapOf(nb); w && w.focus(); }
    if (type === 'separator') { const p = newBlock('paragraph'); insertAfter(nb, p, 'start'); }
  }
  function slashCheck(el, b) {
    if (b.type !== 'paragraph') return;
    const txt = el.textContent;
    if (txt.startsWith('/') && txt.length < 25 && !txt.includes(' ')) {
      if (!slash) insIndex = 0;
      slash = { b };
      openInserter(el.getBoundingClientRect(), { filter: txt.slice(1), onPick: (type) => { b.html = ''; replaceBlock(b, newBlock(type, { id: b.id }), 'start'); if (type === 'separator') insertAfter(byId(b.id), newBlock('paragraph'), 'start'); } });
    } else if (slash) closePops();
  }

  // ---------- eventos del lienzo ----------
  blocksEl.addEventListener('focusin', (e) => { const b = blockOf(e.target); if (b) select(b.id); });
  blocksEl.addEventListener('mousedown', (e) => { const b = blockOf(e.target); if (b && !e.target.closest('[contenteditable],textarea,button,label,input')) { select(b.id); setTimeout(() => wrapOf(b)?.focus(), 0); } });
  blocksEl.addEventListener('input', (e) => {
    const el = e.target; const b = blockOf(el); if (!b) return;
    if (el.matches('.code-edit')) b.text = el.innerText.replace(/\n$/, '');
    else if (el.matches('.html-edit')) { b.html = el.value; el.style.height = 'auto'; el.style.height = Math.max(90, el.scrollHeight) + 'px'; }
    else if (el.matches('.rt')) {
      if (el.innerHTML === '<br>') el.innerHTML = '';
      b[el.dataset.field || 'html'] = el.innerHTML;
      slashCheck(el, b);
    }
    root.classList.add('is-typing');
    changed();
  });
  root.addEventListener('mousemove', () => root.classList.remove('is-typing'));
  blocksEl.addEventListener('paste', (e) => {
    const el = e.target.closest('.rt'); const b = blockOf(e.target);
    if (!el || !b) return;
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    const multi = html ? /<(p|h\d|ul|ol|blockquote|pre|figure)\b/i.test(html) : /\n\s*\n/.test(text);
    if (multi && b.type === 'paragraph' && !el.dataset.field) {
      const parsed = parseBlocks(html ? cleanPasted(html) : text.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join(''));
      if (!parsed.length) return;
      const i = idx(b);
      if (!b.html.trim()) blocks.splice(i, 1, ...parsed); else blocks.splice(i + 1, 0, ...parsed);
      const last = parsed[parsed.length - 1]; selected = last.id; render(); changed(); focusBlock(last, 'end');
    } else if (html && !el.dataset.field) {
      const clean = cleanPasted(html).replace(/^<p>|<\/p>$/g, '').replace(/<\/p><p>/g, '<br>');
      document.execCommand('insertHTML', false, clean);
    } else document.execCommand('insertText', false, text);
  });

  blocksEl.addEventListener('keydown', (e) => {
    const el = e.target; const b = blockOf(el); if (!b) return;
    // Navegación del menú "/"
    if (slash && !inserterEl.hidden) {
      const n = inserterEl._list.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); insIndex = (insIndex + (e.key === 'ArrowDown' ? 1 : n - 1)) % Math.max(1, n); slashCheck(el, b); return; }
      if (e.key === 'Enter' && n) { e.preventDefault(); const pick = inserterEl._pick; const t = inserterEl._list[insIndex]; closePops(); pick(t); return; }
      if (e.key === 'Escape') { e.preventDefault(); closePops(); return; }
    }
    // Bloques no editables seleccionados (imagen, separador)
    if (el.classList.contains('block')) {
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); removeBlock(b); }
      else if (e.key === 'Enter') { e.preventDefault(); insertAfter(b, newBlock('paragraph')); }
      else if (e.key === 'ArrowUp' && idx(b) > 0) { e.preventDefault(); focusBlock(blocks[idx(b) - 1], 'end'); }
      else if (e.key === 'ArrowDown' && idx(b) < blocks.length - 1) { e.preventDefault(); focusBlock(blocks[idx(b) + 1], 'start'); }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && el.matches('.rt')) { e.preventDefault(); makeLink(); return; }
    if (el.matches('.html-edit')) return;
    if (el.matches('.code-edit')) {
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
      else if (e.key === 'ArrowDown' && caretAtEnd(el) && idx(b) < blocks.length - 1) { e.preventDefault(); focusBlock(blocks[idx(b) + 1], 'start'); }
      else if (e.key === 'Backspace' && !el.textContent) { e.preventDefault(); replaceBlock(b, newBlock('paragraph', { id: b.id })); }
      return;
    }
    if (!el.matches('.rt')) return;
    const field = el.dataset.field;
    const i = idx(b);
    if (e.key === 'Enter' && !e.shiftKey) {
      if (b.type === 'list') {
        const s = getSelection(); const li = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('li');
        if (li && !li.textContent.trim() && !li.nextElementSibling) {
          e.preventDefault(); li.remove();
          b.html = el.innerHTML.trim() || '<li></li>';
          insertAfter(b, newBlock('paragraph'));
        }
        return;
      }
      e.preventDefault();
      if (field) { insertAfter(b, newBlock('paragraph')); return; }
      const rest = extractAfterCaret(el);
      b.html = el.innerHTML === '<br>' ? '' : el.innerHTML;
      insertAfter(b, newBlock('paragraph', { html: rest }), 'start');
      return;
    }
    if (e.key === 'Backspace' && getSelection().isCollapsed && caretOffset(el) === 0) {
      if (field) { if (!el.textContent) { e.preventDefault(); focusBlock(b, 'start'); } return; }
      if (b.type === 'list') {
        if (!el.textContent.trim() && el.querySelectorAll('li').length <= 1) { e.preventDefault(); replaceBlock(b, newBlock('paragraph', { id: b.id })); }
        return;
      }
      e.preventDefault();
      const prev = blocks[i - 1];
      if (b.type !== 'paragraph' && !el.textContent && !prev) { replaceBlock(b, newBlock('paragraph', { id: b.id })); return; }
      if (!prev) return;
      if (!el.textContent.trim() && !el.querySelector('img')) { removeBlock(b); return; }
      if (['paragraph', 'heading', 'quote'].includes(prev.type)) {
        prev.html = (prev.html === '<br>' ? '' : prev.html) + '<span data-caret></span>' + b.html;
        blocks.splice(i, 1); selected = prev.id; render(); changed();
        const w = wrapOf(prev); const mark = w.querySelector('[data-caret]'); const ed = mark.closest('.rt');
        ed.focus(); const r = document.createRange(); r.setStartBefore(mark); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        mark.remove(); prev.html = ed.innerHTML;
      } else focusBlock(prev, 'end');
      return;
    }
    if (e.key === 'ArrowUp' && caretOffset(el) === 0 && i > 0 && !field) { e.preventDefault(); focusBlock(blocks[i - 1], 'end'); }
    else if (e.key === 'ArrowDown' && caretAtEnd(el) && i < blocks.length - 1) { e.preventDefault(); focusBlock(blocks[i + 1], 'start'); }
  });

  // Imagen: subir, biblioteca, URL, arrastrar
  async function setImageFromFile(b, file) {
    if (!file || !file.type.startsWith('image/')) return toast('Ese archivo no es una imagen.', 'error');
    const w = wrapOf(b); if (w) w.classList.add('uploading');
    try { const m = await uploadFile(file); Object.assign(b, { src: m.url, alt: m.alt || '' }); render(); changed(); select(b.id); renderSidebar(); }
    catch (err) { errToast(err); if (w) w.classList.remove('uploading'); }
  }
  function pickImage(b) {
    openMediaModal({ title: 'Seleccionar o subir imagen', button: 'Seleccionar', onSelect: (m) => { Object.assign(b, { src: m.url, alt: m.alt || b.alt || '' }); render(); changed(); select(b.id); renderSidebar(); } });
  }
  blocksEl.addEventListener('click', (e) => {
    const b = blockOf(e.target); if (!b) return;
    if (e.target.closest('[data-img-library]')) pickImage(b);
    else if (e.target.closest('[data-img-url]')) { const u = prompt('URL de la imagen', 'https://'); if (u && u !== 'https://') { b.src = u; render(); changed(); select(b.id); } }
  });
  blocksEl.addEventListener('change', (e) => { if (e.target.matches('[data-img-file]')) setImageFromFile(blockOf(e.target), e.target.files[0]); });
  $('.editor-canvas', root).addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  $('.editor-canvas', root).addEventListener('drop', (e) => {
    const f = e.dataTransfer.files[0]; if (!f) return;
    e.preventDefault();
    const target = blockOf(e.target);
    if (target && target.type === 'image' && !target.src) return setImageFromFile(target, f);
    const nb = newBlock('image'); insertAfter(target || blocks[blocks.length - 1], nb, null); setImageFromFile(nb, f);
  });

  // ---------- título ----------
  titleEl.addEventListener('input', () => { S.title = titleEl.value.replace(/\n/g, ' '); autosize(); changed(); updateDocTitle(); });
  titleEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const f = blocks[0]; if (f && f.type === 'paragraph' && !f.html) focusBlock(f, 'start'); else insertAt(0, newBlock('paragraph')); } });
  titleEl.addEventListener('focus', () => select(null));
  const updateDocTitle = () => { $('.eh-doc-title', root).textContent = S.title || 'Sin título'; document.title = `${S.id ? 'Editar' : 'Añadir nueva'} ${L.one} “${S.title || 'Sin título'}” ‹ ${ME.site.name}`; };

  // Clic en el espacio vacío bajo los bloques: añadir párrafo al final
  $('[data-append]', root).addEventListener('click', () => {
    const last = blocks[blocks.length - 1];
    if (last && last.type === 'paragraph' && !last.html) focusBlock(last, 'start');
    else insertAfter(last, newBlock('paragraph'));
  });

  // ---------- cabecera ----------
  function updateHeader() {
    const dirty = isDirty();
    const pub = isPublished();
    const future = S.published_at && new Date(S.published_at) > new Date();
    const draftBtn = $('[data-save-draft]', root);
    draftBtn.hidden = pub;
    draftBtn.textContent = saving ? 'Guardando…' : !dirty && S.id ? 'Guardado ✓' : S.status === 'pending' ? 'Guardar como pendiente' : 'Guardar borrador';
    draftBtn.disabled = saving || (!dirty && !!S.id);
    const primary = $('[data-primary]', root);
    primary.textContent = saving ? 'Guardando…' : pub ? (S.status === 'future' || future ? 'Programar' : 'Actualizar') : !can('publish') ? 'Enviar a revisión' : future ? 'Programar…' : 'Publicar';
    primary.disabled = saving || (pub && !dirty);
    $('.save-state', root).textContent = pub && dirty ? 'Cambios sin guardar' : '';
    $('[data-undo]', root).disabled = hi <= 0 && snap() === hist[0];
    $('[data-redo]', root).disabled = hi >= hist.length - 1;
    $('[data-trash-post]', root).hidden = !S.id;
  }

  async function save(status) {
    if (saving) return;
    if (mode === 'code') { blocks = parseBlocks($('.code-editor', root).value); }
    saving = true; updateHeader();
    const body = {
      type, title: S.title, content: serializeBlocks(blocks), status, slug: S.slug, excerpt: S.excerpt,
      featured_media: S.featured_media, comment_status: S.comment_status, published_at: S.published_at,
      ...(isPage ? { parent_id: S.parent_id, menu_order: S.menu_order } : { categories: S.categories, tags: S.tags, sticky: S.sticky }),
      ...(can('edit_others') ? { author_id: S.author_id } : {}),
    };
    const before = S.status;
    try {
      const p = S.id ? await api('PUT', '/api/posts/' + S.id, body) : await api('POST', '/api/posts', body);
      const wasNew = !S.id;
      Object.assign(S, { id: p.id, status: p.status, slug: p.slug, link: p.link, published_at: p.status === 'draft' || p.status === 'pending' ? S.published_at : p.published_at });
      S.visibility = p.status === 'private' ? 'private' : 'public';
      if (!isPage) { S.categories = p.categories.map((c) => c.id); S.tags = p.tags.map((t) => t.name); }
      if (wasNew) { history.replaceState(null, '', `#/${type}/${p.id}`); lastHash = location.hash; }
      savedState = docState();
      const view = ` <a href="${esc(p.link)}" target="_blank">Ver ${L.one}</a>`;
      const msg = {
        publish: before === 'publish' ? `${L.One} actualizada.${view}` : `${L.One} publicada.${view}`,
        future: `${L.One} programada para el ${fmtDateTime(p.published_at)}.`,
        private: `${L.One} privada ${before === 'private' ? 'actualizada' : 'publicada'}.${view}`,
        pending: `${L.One} enviada a revisión.`,
        draft: before === 'publish' || before === 'private' || before === 'future' ? `${L.One} pasada a borrador.` : 'Borrador guardado.',
      }[p.status];
      toast(msg);
    } catch (err) { errToast(err); }
    finally { saving = false; renderSidebar(); updateHeader(); }
  }
  const primaryAction = () => {
    if (isPublished()) return save(S.visibility === 'private' ? 'private' : (S.status === 'private' ? 'publish' : S.status));
    if (!can('publish')) return save('pending');
    if (!S.title.trim() && !serializeBlocks(blocks).trim()) return toast('No puedes publicar contenido vacío.', 'error');
    return save(S.visibility === 'private' ? 'private' : 'publish');
  };
  function preview() {
    const f = document.createElement('form');
    f.method = 'post'; f.action = '/preview'; f.target = '_blank';
    for (const [k, v] of Object.entries({ title: S.title, content: mode === 'code' ? $('.code-editor', root).value : serializeBlocks(blocks), type, featured_media: S.featured_media, id: S.id || 0 })) {
      const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.append(i);
    }
    document.body.append(f); f.submit(); f.remove();
  }
  function setMode(m) {
    if (m === mode) return;
    if (m === 'code') { $('.code-editor', root).value = serializeBlocks(blocks); }
    else { blocks = parseBlocks($('.code-editor', root).value); if (!blocks.length) blocks = [newBlock('paragraph')]; }
    mode = m;
    blocksEl.hidden = m === 'code'; $('[data-append]', root).hidden = m === 'code';
    const ce = $('.code-editor', root); ce.hidden = m !== 'code';
    if (m === 'code') { ce.style.height = 'auto'; ce.style.height = Math.max(400, ce.scrollHeight) + 'px'; ce.focus(); }
    else render();
    $('[data-mode]', root).textContent = m === 'code' ? 'Editor visual' : 'Editor de código';
    root.classList.toggle('code-mode', m === 'code');
    positionToolbar();
  }
  $('.code-editor', root).addEventListener('input', (e) => { e.target.style.height = 'auto'; e.target.style.height = Math.max(400, e.target.scrollHeight) + 'px'; updateHeader(); });

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button, a'); if (!t) { if (!e.target.closest('.popover')) closePops(); return; }
    if (!t.closest('.popover') && !t.closest('.dropdown') && !t.closest('.block-toolbar')) closePops();
    if (t.matches('[data-inserter]')) {
      const r = t.getBoundingClientRect();
      openInserter(r, { onPick: (type) => insertNew(type) });
    } else if (t.matches('[data-undo]')) undo();
    else if (t.matches('[data-redo]')) redo();
    else if (t.matches('[data-save-draft]')) save(S.status === 'pending' ? 'pending' : 'draft');
    else if (t.matches('[data-primary]')) primaryAction();
    else if (t.matches('[data-preview]')) preview();
    else if (t.matches('[data-toggle-sidebar]')) { sidebar.hidden = !sidebar.hidden; store.set('editor-sidebar', sidebar.hidden ? '0' : '1'); positionToolbar(); }
    else if (t.matches('[data-more]')) { const dm = $('.dropdown-menu', root); dm.hidden = !dm.hidden; }
    else if (t.matches('[data-mode]')) { $('.dropdown-menu', root).hidden = true; setMode(mode === 'code' ? 'visual' : 'code'); }
    else if (t.matches('[data-copy-all]')) { $('.dropdown-menu', root).hidden = true; navigator.clipboard?.writeText(serialize()); toast('Contenido copiado.', 'success', 2000); }
    else if (t.matches('[data-shortcuts]')) {
      $('.dropdown-menu', root).hidden = true;
      openModal('Atajos de teclado', `<table class="shortcuts">${[['Ctrl + S', 'Guardar'], ['Ctrl + Z', 'Deshacer'], ['Ctrl + Shift + Z', 'Rehacer'], ['/', 'Cambiar el tipo de bloque (en un párrafo vacío)'], ['Intro', 'Nuevo bloque / dividir párrafo'], ['Retroceso al inicio', 'Unir con el bloque anterior'], ['Ctrl + B / Ctrl + I', 'Negrita / cursiva'], ['Ctrl + K', 'Insertar enlace'], ['↑ / ↓', 'Moverse entre bloques']].map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table>`);
    } else if (t.matches('[data-trash-post]')) {
      if (!confirm(`¿Mover esta ${L.one} a la papelera?`)) return;
      try { await api('DELETE', '/api/posts/' + S.id); savedState = docState(); toast(`${L.One} movida a la papelera. <a href="#" data-undo="${S.id}">Deshacer</a>`); location.hash = L.list; } catch (err) { errToast(err); }
    } else if (t.matches('[data-tab]')) { sideTab = t.dataset.tab; renderSidebar(); }
  });

  const onKey = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (isPublished()) { if (isDirty()) primaryAction(); } else save(S.status === 'pending' ? 'pending' : 'draft'); }
    else if (mod && e.key.toLowerCase() === 'z' && mode === 'visual' && !e.target.matches('input, .html-edit, .es-body *')) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y' && mode === 'visual' && !e.target.matches('input, .html-edit')) { e.preventDefault(); redo(); }
    else if (e.key === 'Escape') closePops();
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => positionToolbar();
  window.addEventListener('resize', onResize);

  // ---------- barra lateral ----------
  const panel = (title, body, open = true) => `<details class="panel" ${open ? 'open' : ''}><summary>${title}</summary><div class="panel-body">${body}</div></details>`;
  function renderSidebar() {
    $$('.es-tabs [data-tab]', root).forEach((b) => b.classList.toggle('active', b.dataset.tab === sideTab));
    const keepOpen = {}; $$('details.panel', sideBody).forEach((d) => (keepOpen[$('summary', d).textContent] = d.open));
    const isOpen = (title, def = true) => (title in keepOpen ? keepOpen[title] : def);
    if (sideTab === 'block') {
      const b = byId(selected);
      if (!b) { sideBody.innerHTML = '<p class="es-empty">No hay ningún bloque seleccionado.</p>'; return; }
      const T = BLOCK_TYPES[b.type];
      let settings = '';
      if (b.type === 'image' && b.src) settings = `<label>Texto alternativo<textarea data-bf="alt" rows="3">${esc(b.alt || '')}</textarea><small>Describe el propósito de la imagen para lectores de pantalla.</small></label>
        <label>Alineación<select data-bf="align"><option value="">Ninguna</option><option value="center" ${b.align === 'center' ? 'selected' : ''}>Centro</option><option value="wide" ${b.align === 'wide' ? 'selected' : ''}>Ancho completo</option></select></label>
        <label>URL<input data-bf="src" value="${esc(b.src)}"></label>`;
      if (b.type === 'button') settings = `<label>URL del enlace<input data-bf="url" value="${esc(b.url || '')}" placeholder="https://"></label>`;
      if (b.type === 'heading') settings = `<label>Nivel<select data-bf="level">${[2, 3, 4, 5, 6].map((l) => `<option value="${l}" ${b.level === l ? 'selected' : ''}>H${l}</option>`).join('')}</select></label>`;
      if (b.type === 'list') settings = `<label class="check"><input type="checkbox" data-bf="ordered" ${b.ordered ? 'checked' : ''}> Lista ordenada (numerada)</label>`;
      sideBody.innerHTML = `<div class="block-card">${icon(T.icon)}<div><b>${T.label}</b><p>${T.desc}</p></div></div>${settings ? panel('Configuración', `<div class="form-stack">${settings}</div>`) : ''}`;
      return;
    }
    const future = S.published_at && new Date(S.published_at) > new Date();
    const statusLabel = { publish: 'Publicada', future: 'Programada', draft: 'Borrador', pending: 'Pendiente de revisión', private: 'Privada' }[S.status];
    const catTree = termTree(cats);
    let html = panel('Resumen', `
      <div class="kv"><span>Estado</span><b>${statusLabel}</b></div>
      <div class="kv"><span>Visibilidad</span><select data-sf="visibility" ${can('publish') ? '' : 'disabled'}><option value="public">Pública</option><option value="private" ${S.visibility === 'private' ? 'selected' : ''}>Privada</option></select></div>
      <div class="kv"><span>Publicar</span><div class="date-field">${S.published_at || S.status === 'future' ? `<input type="datetime-local" data-sf="published_at" value="${toLocalInput(S.published_at || new Date().toISOString())}">${!isPublished() ? '<button class="button-link" data-date-now title="Publicar inmediatamente">×</button>' : ''}` : '<button class="button-link" data-set-date>Inmediatamente</button>'}</div></div>
      ${future && !isPublished() ? '<p class="hint">Se programará para la fecha indicada.</p>' : ''}
      <div class="kv slug-kv"><span>Enlace</span><div><div class="slug-row"><span class="slug-prefix">/</span><input data-sf="slug" value="${esc(S.slug)}" placeholder="se genera del título"></div>${S.id && S.link ? `<a href="${esc(S.link)}" target="_blank" class="slug-link">${esc(location.origin + S.link)} ${icon('external')}</a>` : ''}</div></div>
      ${users.length ? `<div class="kv"><span>Autor</span><select data-sf="author_id">${users.map((u) => `<option value="${u.id}" ${u.id === S.author_id ? 'selected' : ''}>${esc(u.display_name || u.login)}</option>`).join('')}</select></div>` : ''}
      ${!isPage ? `<label class="check"><input type="checkbox" data-sf="sticky" ${S.sticky ? 'checked' : ''}> Fijar en la portada del blog</label>` : ''}
      ${isPublished() ? `<button class="button full" data-switch-draft>Cambiar a borrador</button>` : ''}
      ${S.id ? `<button class="button-link delete full-link" data-trash-post>Enviar a la papelera</button>` : ''}`, isOpen('Resumen'));
    if (!isPage) {
      html += panel('Categorías', `<div class="cat-list">${catTree.map((c) => `<label class="check" style="padding-left:${c.depth * 16}px"><input type="checkbox" data-cat="${c.id}" ${S.categories.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>
        ${can('manage_terms') || can('publish') ? `<details class="add-cat"><summary class="button-link">Añadir nueva categoría</summary><div class="form-stack"><input data-new-cat placeholder="Nombre de la nueva categoría"><select data-new-cat-parent><option value="0">— Categoría superior —</option>${catTree.map((c) => `<option value="${c.id}">${'&nbsp;&nbsp;'.repeat(c.depth)}${esc(c.name)}</option>`).join('')}</select><button class="button" data-add-cat>Añadir nueva categoría</button></div></details>` : ''}`, isOpen('Categorías'));
      html += panel('Etiquetas', `<div class="tag-input"><div class="chips">${S.tags.map((t, i) => `<span class="chip">${esc(t)}<button data-rm-tag="${i}" aria-label="Quitar ${esc(t)}">×</button></span>`).join('')}</div>
        <input data-tag-input list="tag-suggest" placeholder="Añadir nueva etiqueta"><datalist id="tag-suggest">${tagList.map((t) => `<option value="${esc(t.name)}">`).join('')}</datalist></div>
        <small class="hint">Separa con comas o la tecla Intro.</small>`, isOpen('Etiquetas'));
    }
    html += panel('Imagen destacada', S.featured_url
      ? `<button class="featured-preview" data-featured title="Reemplazar imagen"><img src="${esc(S.featured_url)}" alt=""></button><div class="row-btns"><button class="button" data-featured>Reemplazar</button><button class="button-link delete" data-rm-featured>Eliminar</button></div>`
      : `<button class="featured-empty" data-featured>Establecer la imagen destacada</button>`, isOpen('Imagen destacada'));
    if (isPage) html += panel('Atributos de página', `<div class="form-stack"><label>Página superior<select data-sf="parent_id"><option value="0">(sin superior)</option>${pages.filter((p) => p.id !== S.id).map((p) => `<option value="${p.id}" ${p.id === S.parent_id ? 'selected' : ''}>${esc(p.title || '(sin título)')}</option>`).join('')}</select></label><label>Orden<input type="number" data-sf="menu_order" value="${S.menu_order}"></label></div>`, isOpen('Atributos de página'));
    html += panel('Extracto', `<textarea data-sf="excerpt" rows="3" placeholder="Escribe un extracto (opcional)">${esc(S.excerpt)}</textarea><small class="hint">Si lo dejas vacío, se generará automáticamente a partir del contenido.</small>`, isOpen('Extracto', false));
    html += panel('Comentarios', `<label class="check"><input type="checkbox" data-sf="comment_status" ${S.comment_status === 'open' ? 'checked' : ''}> Permitir comentarios</label>`, isOpen('Comentarios', !isPage));
    const words = (serializeBlocks(blocks).replace(/<[^>]+>/g, ' ').match(/\S+/g) || []).length;
    html += `<p class="es-stats">${words} ${words === 1 ? 'palabra' : 'palabras'} · ${blocks.length} ${blocks.length === 1 ? 'bloque' : 'bloques'} · ~${Math.max(1, Math.round(words / 200))} min de lectura</p>`;
    sideBody.innerHTML = html;
  }
  const toLocalInput = (iso) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

  sideBody.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.bf) {
      const b = byId(selected); if (!b) return;
      const k = t.dataset.bf;
      b[k] = t.type === 'checkbox' ? t.checked : k === 'level' ? Number(t.value) : t.value;
      if (k !== 'alt' && k !== 'url' && k !== 'src') { render(); }
      else if (k === 'src') { const img = $('img', wrapOf(b)); if (img) img.src = t.value; }
      changed(); positionToolbar();
      return;
    }
    const k = t.dataset.sf; if (!k) return;
    if (k === 'sticky') S.sticky = t.checked;
    else if (k === 'comment_status') S.comment_status = t.checked ? 'open' : 'closed';
    else if (k === 'published_at') S.published_at = t.value ? new Date(t.value).toISOString() : null;
    else if (k === 'author_id' || k === 'parent_id' || k === 'menu_order') S[k] = Number(t.value);
    else if (k === 'slug') S.slug = t.value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9-]+/g, '-');
    else S[k] = t.value;
    updateHeader();
    if (k === 'visibility') renderSidebar();
  });
  sideBody.addEventListener('change', (e) => {
    if (e.target.dataset.cat) {
      const cid = Number(e.target.dataset.cat);
      S.categories = e.target.checked ? [...S.categories, cid] : S.categories.filter((x) => x !== cid);
      updateHeader();
    }
    if (e.target.dataset.sf === 'slug') e.target.value = S.slug = S.slug.replace(/^-+|-+$/g, '');
    if (e.target.dataset.sf === 'published_at') renderSidebar();
  });
  const addTags = (raw) => {
    for (const t of raw.split(',').map((x) => x.trim()).filter(Boolean)) if (!S.tags.some((x) => x.toLowerCase() === t.toLowerCase())) S.tags.push(t);
    renderSidebar(); updateHeader();
    const inp = $('[data-tag-input]', sideBody); inp && inp.focus();
  };
  sideBody.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t.matches('[data-tag-input]')) {
      if ((e.key === 'Enter' || e.key === ',') && t.value.trim()) { e.preventDefault(); addTags(t.value); }
      else if (e.key === 'Backspace' && !t.value && S.tags.length) { S.tags.pop(); renderSidebar(); updateHeader(); $('[data-tag-input]', sideBody).focus(); }
    }
    if (t.matches('[data-new-cat]') && e.key === 'Enter') { e.preventDefault(); $('[data-add-cat]', sideBody).click(); }
  });
  sideBody.addEventListener('focusout', (e) => { if (e.target.matches('[data-tag-input]') && e.target.value.trim()) addTags(e.target.value); });
  sideBody.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.rmTag !== undefined) { S.tags.splice(Number(t.dataset.rmTag), 1); renderSidebar(); updateHeader(); }
    else if (t.matches('[data-featured]')) openMediaModal({ title: 'Imagen destacada', button: 'Establecer la imagen destacada', onSelect: (m) => { S.featured_media = m.id; S.featured_url = m.url; renderSidebar(); updateHeader(); } });
    else if (t.matches('[data-rm-featured]')) { S.featured_media = 0; S.featured_url = ''; renderSidebar(); updateHeader(); }
    else if (t.matches('[data-set-date]')) { S.published_at = new Date(Date.now() + 864e5).toISOString(); renderSidebar(); updateHeader(); $('[data-sf="published_at"]', sideBody)?.focus(); }
    else if (t.matches('[data-date-now]')) { S.published_at = null; renderSidebar(); updateHeader(); }
    else if (t.matches('[data-switch-draft]')) { if (confirm(`¿Seguro que quieres despublicar esta ${L.one}?`)) save('draft'); }
    else if (t.matches('[data-add-cat]')) {
      const name = $('[data-new-cat]', sideBody).value.trim(); if (!name) return;
      try {
        const c = await api('POST', '/api/terms', { taxonomy: 'category', name, parent_id: Number($('[data-new-cat-parent]', sideBody).value) });
        cats.push({ ...c, count: 0 }); S.categories.push(c.id); renderSidebar(); updateHeader();
        $('.add-cat', sideBody).open = true; $('[data-new-cat]', sideBody).focus();
      } catch (err) { errToast(err); }
    }
  });

  // ---------- inicio ----------
  render(); autosize(); updateDocTitle(); renderSidebar(); updateHeader();
  if (!S.id) titleEl.focus();
  return {
    isDirty,
    cleanup: () => { document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); document.body.classList.remove('fullscreen'); },
  };
}
