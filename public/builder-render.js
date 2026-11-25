/* Teducas Builder — renderizador de diseños (compartido entre el servidor y el navegador) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TB = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => { u = String(u ?? '').trim(); return /^(javascript|vbscript|data):/i.test(u) ? '#' : u; };
  const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
  const px = (v) => (num(v) == null ? '' : num(v) + 'px');
  const color = (c) => { c = String(c ?? '').trim(); return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|transparent)$/i.test(c) ? c : ''; };
  const align = (a) => (['left', 'center', 'right', 'justify'].includes(a) ? a : '');
  const css = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false).map(([k, v]) => `${k}:${v}`).join(';');
  // Secciones con fondo propio: se marcan como claras u oscuras para que el texto se lea en cualquier modo
  const tone = (bg) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(bg || '').trim());
    if (!m) return '';
    const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? ' tb-on-light' : ' tb-on-dark';
  };
  const attrStyle = (o) => { const s = css(o); return s ? ` style="${esc(s)}"` : ''; };

  const LABELS = {
    section: 'Sección', column: 'Columna', heading: 'Título', text: 'Texto', image: 'Imagen', button: 'Botón', spacer: 'Espaciador',
    divider: 'Separador', video: 'Vídeo', card: 'Tarjeta', iconbox: 'Característica', list: 'Lista', testimonial: 'Testimonio',
    counter: 'Contador', faq: 'Preguntas', html: 'HTML',
  };

  // Ajustes comunes de "Avanzado"
  function common(s) {
    const cls = [];
    if (s.hideDesktop) cls.push('tb-hide-d');
    if (s.hideTablet) cls.push('tb-hide-t');
    if (s.hideMobile) cls.push('tb-hide-m');
    if (s.anim && s.anim !== 'none') cls.push('tb-anim', 'tb-anim-' + String(s.anim).replace(/[^a-z-]/g, ''));
    if (s.cls) cls.push(...String(s.cls).split(/\s+/).filter((c) => /^[\w-]+$/.test(c)));
    return {
      cls: cls.join(' '),
      style: { 'margin-top': px(s.mt), 'margin-bottom': px(s.mb) },
      id: s.anchor && /^[\w-]+$/.test(s.anchor) ? ` id="${s.anchor}"` : '',
    };
  }

  function videoEmbed(url) {
    url = String(url || '').trim();
    let m;
    if ((m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/))) return `<iframe src="https://www.youtube-nocookie.com/embed/${m[1]}" title="Vídeo" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
    if ((m = url.match(/vimeo\.com\/(\d+)/))) return `<iframe src="https://player.vimeo.com/video/${m[1]}" title="Vídeo" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>`;
    if (/\.(mp4|webm)(\?|$)/i.test(url) || url.startsWith('/uploads/')) return `<video src="${esc(safeUrl(url))}" controls preload="metadata"></video>`;
    return '';
  }

  // ---------- elementos ----------
  const W = {
    heading(s, ed) {
      const tag = ['h1', 'h2', 'h3', 'h4', 'p'].includes(s.tag) ? s.tag : 'h2';
      return `<${tag} class="tb-heading tb-font-${s.font === 'sans' ? 'sans' : 'serif'}"${ed('text')}${attrStyle({ 'font-size': px(s.size), color: color(s.color), 'text-align': align(s.align), 'font-weight': num(s.weight) || '' })}>${s.text || ''}</${tag}>`;
    },
    text(s, ed) {
      return `<div class="tb-text"${ed('html')}${attrStyle({ 'font-size': px(s.size), color: color(s.color), 'text-align': align(s.align) })}>${s.html || ''}</div>`;
    },
    image(s, ed, edit) {
      if (!s.src) return edit ? '<div class="tbe-placeholder"><b>Imagen</b><span>Elige una imagen en el panel de la izquierda</span></div>' : '';
      const img = `<img src="${esc(safeUrl(s.src))}" alt="${esc(s.alt)}" loading="lazy"${attrStyle({ width: (num(s.width) || 100) + '%', 'border-radius': px(s.radius) })}>`;
      return `<figure class="tb-image"${attrStyle({ 'text-align': align(s.align) })}>${s.link && !edit ? `<a href="${esc(safeUrl(s.link))}">${img}</a>` : img}${s.caption ? `<figcaption>${esc(s.caption)}</figcaption>` : ''}</figure>`;
    },
    button(s, ed, edit) {
      const one = (text, url, variant, field) => `<a class="tb-btn tb-btn-${['primary', 'outline', 'dark', 'light'].includes(variant) ? variant : 'primary'} tb-btn-${['sm', 'md', 'lg'].includes(s.size) ? s.size : 'md'}${s.full ? ' tb-btn-block' : ''}" href="${esc(safeUrl(url || '#'))}"${s.newtab && !edit ? ' target="_blank" rel="noopener"' : ''}${ed(field)}>${text || ''}</a>`;
      return `<div class="tb-btn-wrap"${attrStyle({ 'text-align': align(s.align), 'justify-content': { center: 'center', right: 'flex-end' }[s.align] || '' })}>${one(s.text, s.url, s.variant, 'text')}${s.text2 ? one(s.text2, s.url2, s.variant2 || 'outline', 'text2') : ''}</div>`;
    },
    spacer(s) { return `<div class="tb-spacer"${attrStyle({ height: px(num(s.height) ?? 40) })}></div>`; },
    divider(s) {
      const style = { solid: 'solid', dashed: 'dashed', dots: 'dotted' }[s.variant] || 'solid';
      const margin = s.align === 'left' ? '0 auto 0 0' : s.align === 'right' ? '0 0 0 auto' : '0 auto';
      return `<div class="tb-divider"><hr${attrStyle({ 'border-top': `${num(s.thickness) || 1}px ${style} ${color(s.color) || 'currentColor'}`, width: (num(s.width) || 100) + '%', margin })}></div>`;
    },
    video(s, ed, edit) {
      const v = videoEmbed(s.url);
      if (!v) return edit ? '<div class="tbe-placeholder"><b>Vídeo</b><span>Pega un enlace de YouTube, Vimeo o un archivo MP4</span></div>' : '';
      return `<div class="tb-video"${attrStyle({ 'aspect-ratio': /^\d+\/\d+$/.test(s.ratio) ? s.ratio : '16/9' })}>${v}${edit ? '<div class="tbe-shield"></div>' : ''}</div>`;
    },
    card(s, ed, edit) {
      return `<article class="tb-card"${attrStyle({ background: color(s.bg), 'border-radius': px(s.radius) })}>
        ${s.image ? `<img class="tb-card-img" src="${esc(safeUrl(s.image))}" alt="" loading="lazy">` : ''}
        <div class="tb-card-body">${s.tag ? `<span class="tb-card-tag">${esc(s.tag)}</span>` : ''}
        <h3 class="tb-card-title"${ed('title')}>${s.title || ''}</h3><div class="tb-card-text"${ed('text')}>${s.text || ''}</div>
        ${s.btnText ? `<a class="tb-btn tb-btn-primary tb-btn-sm" href="${esc(safeUrl(s.btnUrl || '#'))}">${esc(s.btnText)}</a>` : ''}</div></article>`;
    },
    iconbox(s, ed) {
      return `<div class="tb-iconbox"${attrStyle({ 'text-align': align(s.align) })}><div class="tb-icon"${attrStyle({ background: color(s.iconBg), color: color(s.iconColor) })}>${esc(s.icon || '★')}</div>
        <h3 class="tb-iconbox-title"${ed('title')}>${s.title || ''}</h3><div class="tb-iconbox-text"${ed('text')}>${s.text || ''}</div></div>`;
    },
    list(s) {
      const items = String(s.items || '').split('\n').map((x) => x.trim()).filter(Boolean);
      return `<ul class="tb-list"${attrStyle({ 'font-size': px(s.size) })}>${items.map((it) => `<li><span class="tb-list-icon"${attrStyle({ color: color(s.color) })}>${esc(s.icon || '✓')}</span><span>${esc(it)}</span></li>`).join('')}</ul>`;
    },
    testimonial(s, ed) {
      const name = String(s.name || '');
      return `<figure class="tb-testimonial"><blockquote${ed('quote')}>${s.quote || ''}</blockquote><figcaption>
        ${s.image ? `<img src="${esc(safeUrl(s.image))}" alt="">` : `<span class="tb-avatar">${esc(name.trim().charAt(0).toUpperCase() || '?')}</span>`}
        <span><b>${esc(name)}</b>${s.role ? `<small>${esc(s.role)}</small>` : ''}</span></figcaption></figure>`;
    },
    counter(s) {
      const n = num(s.number) ?? 0;
      return `<div class="tb-counter"${attrStyle({ 'text-align': align(s.align) })}><div class="tb-counter-num"${attrStyle({ color: color(s.color) })}>${esc(s.prefix)}<span data-tb-count="${n}">${n.toLocaleString('es-ES')}</span>${esc(s.suffix)}</div><div class="tb-counter-label">${esc(s.label)}</div></div>`;
    },
    faq(s) {
      const items = String(s.items || '').split('\n').map((l) => l.split('::')).filter((p) => p[0] && p[0].trim());
      return `<div class="tb-faq">${items.map(([q, a = '']) => `<details><summary>${esc(q.trim())}</summary><div class="tb-faq-a">${esc(a.trim())}</div></details>`).join('')}</div>`;
    },
    html(s, ed, edit) { return `<div class="tb-html">${s.code || ''}${edit ? '<div class="tbe-shield"></div>' : ''}</div>`; },
  };

  const ICON = {
    up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    move: '<path d="M5 9 2 12l3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>', plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  };
  const ico = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
  const btn = (act, icon, title) => `<button type="button" data-tbe="${act}" title="${title}">${ico(icon)}</button>`;

  function widget(w, edit) {
    const s = w.settings || {};
    const fn = W[w.type];
    if (!fn) return '';
    const ed = (field) => (edit ? ` contenteditable="true" data-tb-field="${field}"` : '');
    const c = common(s);
    const st = attrStyle({ ...c.style, padding: px(s.pad) });
    const bar = edit ? `<div class="tbe-bar tbe-w-bar" contenteditable="false"><span class="tbe-handle" draggable="true" data-tbe-drag title="Arrastrar para mover">${ico('move')}</span><span class="tbe-label">${LABELS[w.type]}</span>${btn('dup', 'copy', 'Duplicar')}${btn('del', 'trash', 'Eliminar')}</div>` : '';
    return `<div class="tb-widget tb-w-${w.type}${c.cls ? ' ' + c.cls : ''}"${c.id} data-tb-id="${esc(w.id)}"${edit ? ' data-tb-kind="widget"' : ''}${st}>${bar}${fn(s, ed, edit)}</div>`;
  }

  function column(col, edit, count) {
    const s = col.settings || {};
    const c = common(s);
    const st = attrStyle({ ...c.style, background: color(s.bg), padding: px(s.pad), 'border-radius': px(s.radius), 'text-align': align(s.align) });
    const widgets = (col.widgets || []).map((w) => widget(w, edit)).join('');
    const bar = edit && count > 1 ? `<div class="tbe-bar tbe-col-bar" contenteditable="false"><button type="button" data-tbe="select-col" title="Editar columna">${ico('edit')}<span>Columna</span></button></div>` : '';
    const empty = edit && !widgets ? '<div class="tbe-empty"><button type="button" data-tbe="add-here" title="Añadir elemento">+</button><span>Arrastra un elemento aquí</span></div>' : '';
    return `<div class="tb-col${c.cls ? ' ' + c.cls : ''}"${c.id} data-tb-id="${esc(col.id)}"${edit ? ' data-tb-kind="column"' : ''}${st}>${bar}${widgets}${empty}</div>`;
  }

  function section(sec, edit) {
    const s = sec.settings || {};
    const c = common(s);
    const cols = sec.columns || [];
    const bgImg = s.bgImage ? `url("${String(safeUrl(s.bgImage)).replace(/["\\()]/g, '')}")` : '';
    const st = attrStyle({
      ...c.style, 'background-color': color(s.bg), 'background-image': bgImg, color: color(s.color),
      'padding-top': px(num(s.pt) ?? 80), 'padding-bottom': px(num(s.pb) ?? 80), 'min-height': num(s.minh) ? num(s.minh) + 'vh' : '',
    });
    const overlay = s.bgImage && num(s.overlay) ? `<div class="tb-overlay"${attrStyle({ background: color(s.overlayColor) || '#000', opacity: Math.min(100, num(s.overlay)) / 100 })}></div>` : '';
    const grid = cols.map((cl) => (num(cl.settings && cl.settings.width) || Math.round(100 / cols.length)) + 'fr').join(' ');
    const bar = edit ? `<div class="tbe-bar tbe-sec-bar" contenteditable="false">${btn('add-section-before', 'plus', 'Añadir sección encima')}${btn('sec-up', 'up', 'Subir')}${btn('sec-down', 'down', 'Bajar')}<button type="button" data-tbe="select-sec" title="Editar sección">${ico('edit')}<span>Sección</span></button>${btn('dup', 'copy', 'Duplicar')}${btn('save-tpl', 'star', 'Guardar como plantilla')}${btn('del', 'trash', 'Eliminar')}</div>` : '';
    return `<section class="tb-section ${s.width === 'full' ? 'tb-full' : 'tb-boxed'}${s.bgImage ? ' tb-has-bg' : ''}${color(s.color) ? ' tb-has-color' : ''}${tone(s.bg)} tb-valign-${['center', 'bottom'].includes(s.valign) ? s.valign : 'top'}${c.cls ? ' ' + c.cls : ''}"${c.id} data-tb-id="${esc(sec.id)}"${edit ? ' data-tb-kind="section"' : ''}${st}>${overlay}${bar}
      <div class="tb-container"><div class="tb-row tb-cols-${cols.length}"${attrStyle({ 'grid-template-columns': grid, gap: px(num(s.gap) ?? 32) })}>${cols.map((col) => column(col, edit, cols.length)).join('')}</div></div></section>`;
  }

  function renderLayout(layout, opts = {}) {
    const sections = layout && Array.isArray(layout.sections) ? layout.sections : [];
    return sections.map((s) => section(s, !!opts.edit)).join('\n');
  }

  return { renderLayout, LABELS, esc, videoEmbed };
});
