'use strict';
/* Teducas Studio — cursos, ventas y pagos en el panel (usa utilidades globales de admin.js) */

Object.assign(ICONS, {
  course: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
  card2: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
});

const LEVEL_OPTS = [['', 'Sin especificar'], ['inicial', 'Inicial'], ['intermedio', 'Intermedio'], ['avanzado', 'Avanzado']];
const ORDER_ST = { paid: 'Pagado', pending: 'Pendiente', failed: 'Fallido', refunded: 'Reembolsado' };
const PROVIDER_LBL = { stripe: 'Stripe', square: 'Square', demo: 'Prueba', free: 'Gratis', manual: 'Manual' };

// Editor de texto enriquecido sencillo (negrita, cursiva, enlace, lista, títulos)
function richEditor(name, html, placeholder = '') {
  return `<div class="rich" data-rich="${name}"><div class="rich-bar">${[['bold', '<b>B</b>', 'Negrita'], ['italic', '<i>I</i>', 'Cursiva'], ['formatBlock:h3', 'H3', 'Subtítulo'], ['insertUnorderedList', icon('list'), 'Lista'], ['link', icon('link'), 'Enlace'], ['removeFormat', '⌫', 'Quitar formato']]
    .map(([c, h, t]) => `<button type="button" data-rcmd="${c}" title="${t}">${h}</button>`).join('')}</div><div class="rich-ed" contenteditable="true" data-placeholder="${esc(placeholder)}">${html || ''}</div></div>`;
}
function bindRich(root) {
  root.addEventListener('mousedown', (e) => { if (e.target.closest('[data-rcmd]')) e.preventDefault(); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rcmd]'); if (!b) return;
    const ed = b.closest('.rich').querySelector('.rich-ed'); ed.focus();
    const [cmd, arg] = b.dataset.rcmd.split(':');
    if (cmd === 'link') { const u = prompt('Dirección del enlace', 'https://'); if (u && u !== 'https://') document.execCommand('createLink', false, u); }
    else document.execCommand(cmd, false, arg ? `<${arg}>` : undefined);
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const richValue = (root, name) => { const ed = $(`[data-rich="${name}"] .rich-ed`, root); return ed && ed.innerHTML !== '<br>' ? ed.innerHTML : ''; };

// ================= listado de cursos =================
async function Courses(q) {
  const root = mount();
  const list = await api('GET', '/api/courses');
  const status = q.status || 'all';
  const shown = status === 'all' ? list : list.filter((c) => c.status === status);
  const count = (s) => list.filter((c) => c.status === s).length;
  root.innerHTML = `<div class="page-head"><h1>Cursos</h1><a class="page-title-action" href="#/course-new">Nuevo curso</a><a class="button" href="/cursos" target="_blank">${icon('external')}Ver catálogo</a></div>
    <div class="list-head"><ul class="subsubsub">${[['all', 'Todos', list.length], ['publish', 'Publicados', count('publish')], ['draft', 'Borradores', count('draft')]].map(([k, l, n]) => `<li><a href="${qs('#/courses', { status: k === 'all' ? '' : k })}" class="${status === k ? 'current' : ''}">${l} <span class="count">(${n})</span></a></li>`).join('')}</ul></div>
    ${shown.length ? `<div class="course-grid">${shown.map((c) => `<a class="course-card" href="#/course/${c.id}">
      <div class="course-cover">${c.cover_url ? `<img src="${esc(c.cover_url)}" alt="">` : `<span>${icon('course')}</span>`}<span class="course-status ${c.status}">${c.status === 'publish' ? 'Publicado' : 'Borrador'}</span></div>
      <div class="course-body"><b>${esc(c.title)}</b><span class="muted">${esc(c.subtitle || '')}</span>
      <div class="course-stats"><span>${icon('play')}${c.lessons} lecciones</span><span>${icon('users')}${c.students} alumnos</span></div>
      <div class="course-foot"><span class="course-price">${esc(c.price_label)}</span><span class="muted">Ingresos: ${esc(c.revenue_label === 'Gratis' ? '—' : c.revenue_label)}</span></div></div></a>`).join('')}</div>`
      : `<div class="empty-state">${icon('course')}<h2>${list.length ? 'No hay cursos en este estado' : 'Crea tu primer curso'}</h2><p class="muted">Añade lecciones con vídeo, texto y materiales descargables, ponle precio y empieza a vender.</p><a class="button button-primary button-large" href="#/course-new">${icon('plus')}Nuevo curso</a></div>`}`;
}

// ================= editor de curso =================
async function CourseEdit(id, q = {}) {
  const root = mount();
  const [course, pay] = await Promise.all([id ? api('GET', '/api/courses/' + id) : null, can('manage_payments') ? api('GET', '/api/payments/settings').catch(() => null) : null]);
  const C = course || { title: '', subtitle: '', description: '', price_cents: 0, currency: pay?.currency || 'USD', level: '', status: 'draft', cover_media: 0, cover_url: '', slug: '', lessons: [], students: 0 };
  let tab = q.tab || 'content';
  let dirty = false;
  const currencies = pay?.currencies || ['USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'GBP', 'CAD'];
  const render = () => {
    root.innerHTML = `<div class="page-head"><a class="button-link" href="#/courses">← Cursos</a></div>
    <div class="page-head"><h1>${id ? esc(C.title || 'Curso') : 'Nuevo curso'}</h1>${id ? `<a class="button" href="${esc(C.link)}" target="_blank">${icon('external')}Ver curso</a>` : ''}</div>
    ${id ? `<ul class="subsubsub tabs-pill">${[['content', 'Contenido'], ['lessons', `Lecciones (${C.lessons.length})`], ['students', `Alumnos (${C.students})`]].map(([k, l]) => `<li><a href="#" data-tab="${k}" class="${tab === k ? 'current' : ''}">${l}</a></li>`).join('')}</ul>` : ''}
    <div class="course-edit">
      <div class="course-main">${tab === 'lessons' ? lessonsHtml() : tab === 'students' ? '<div class="loading"><span class="spinner"></span></div>' : `
        <section class="card-box form-stack">
          <label>Título del curso<input name="title" value="${esc(C.title)}" placeholder="Ej. Diseño gráfico desde cero" required maxlength="200"></label>
          <label>Subtítulo<input name="subtitle" value="${esc(C.subtitle)}" placeholder="Una frase que resuma lo que aprenderá el alumno" maxlength="300"></label>
          <div><span class="field-label">Descripción</span>${richEditor('description', C.description, 'Explica qué aprenderá el alumno, a quién va dirigido y qué necesita…')}</div>
        </section>`}</div>
      <aside class="course-side">
        <section class="card-box form-stack">
          <h3>Publicación</h3>
          <label>Estado<select name="status"><option value="draft" ${C.status === 'draft' ? 'selected' : ''}>Borrador (oculto)</option><option value="publish" ${C.status === 'publish' ? 'selected' : ''}>Publicado</option></select></label>
          <div class="price-row"><label>Precio<input name="price" type="number" min="0" step="0.01" value="${(C.price_cents / 100).toFixed(2)}"></label><label>Moneda<select name="currency">${currencies.map((c) => `<option ${C.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
          <small>Pon 0 para que el curso sea gratuito.</small>
          <label>Nivel<select name="level">${LEVEL_OPTS.map(([k, l]) => `<option value="${k}" ${C.level === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          ${id ? `<label>Dirección<div class="slug-row"><span class="slug-prefix">/cursos/</span><input name="slug" value="${esc(C.slug)}"></div></label>` : ''}
          <button class="button button-primary button-large" data-save>${id ? 'Guardar cambios' : 'Crear curso'}</button>
          ${id ? '<button class="button-link delete" data-del-course>Borrar curso</button>' : ''}
        </section>
        <section class="card-box form-stack">
          <h3>Portada</h3>
          ${C.cover_url ? `<img class="cover-prev" src="${esc(C.cover_url)}" alt="">` : '<div class="cover-empty">Sin portada</div>'}
          <div class="row-btns"><button class="button" data-cover>${C.cover_url ? 'Cambiar' : 'Elegir imagen'}</button>${C.cover_url ? '<button class="button-link delete" data-cover-rm>Quitar</button>' : ''}</div>
        </section>
        ${!pay || (!pay.stripe.enabled && !pay.square.enabled) ? `<div class="notice notice-info"><p>${can('manage_payments') ? 'Aún no has conectado Stripe ni Square. <a href="#/settings/payments">Configurar pagos</a>' : 'Los pagos los configura un administrador.'}</p></div>` : ''}
      </aside>
    </div>`;
    if (tab === 'students') loadStudents();
  };
  const collect = () => {
    const v = {};
    $$('.course-edit [name]', root).forEach((el) => (v[el.name] = el.value));
    const d = $('[data-rich="description"]', root); if (d) v.description = richValue(root, 'description');
    return v;
  };
  async function save() {
    const v = collect();
    if (tab === 'content' && !String(v.title || C.title).trim()) return toast('El curso necesita un título.', 'error');
    const body = { ...v, title: v.title ?? C.title, subtitle: v.subtitle ?? C.subtitle, description: v.description ?? C.description, cover_media: C.cover_media };
    try {
      const r = id ? await api('PUT', '/api/courses/' + id, body) : await api('POST', '/api/courses', body);
      dirty = false;
      if (!id) { toast('Curso creado. Ahora añade las lecciones.'); location.hash = `#/course/${r.id}?tab=lessons`; return; }
      Object.assign(C, r); toast(`Curso guardado.${r.status === 'publish' ? ` <a href="${esc(r.link)}" target="_blank">Ver curso</a>` : ''}`); render();
    } catch (e) { errToast(e); }
  }
  // ---- lecciones ----
  function lessonsHtml() {
    return `<section class="card-box">
      <div class="box-head"><h3>Lecciones</h3><button class="button button-primary" data-add-lesson>${icon('plus')}Añadir lección</button></div>
      ${C.lessons.length ? `<ol class="lesson-list">${C.lessons.map((l, i) => `<li data-lid="${l.id}" draggable="true">
        <span class="grip" title="Arrastra para reordenar">${icon('grip')}</span><span class="lnum">${i + 1}</span>
        <div class="linfo"><b>${esc(l.title)}</b><span class="muted">${l.video_url ? '🎬 Vídeo' : '📝 Texto'}${l.duration_min ? ` · ${l.duration_min} min` : ''}${l.attachment_media ? ' · 📎 Material' : ''}</span></div>
        ${l.is_preview ? '<span class="post-state">Vista previa gratis</span>' : `<span class="lock-ico" title="Solo alumnos inscritos">${icon('lock')}</span>`}
        <span class="lactions"><button class="icon-btn sm" data-move-l="-1" ${i === 0 ? 'disabled' : ''} title="Subir">${icon('up')}</button><button class="icon-btn sm" data-move-l="1" ${i === C.lessons.length - 1 ? 'disabled' : ''} title="Bajar">${icon('down')}</button>
        <button class="button" data-edit-lesson>Editar</button><button class="icon-btn sm" data-del-lesson title="Borrar">${icon('trash')}</button></span></li>`).join('')}</ol>`
        : `<div class="empty-state small">${icon('play')}<p>Este curso aún no tiene lecciones. Añade la primera: puede ser un vídeo de YouTube o Vimeo, un vídeo subido a la biblioteca o una lección de texto.</p></div>`}
      <p class="description">Marca alguna lección como «vista previa gratis» para que cualquier visitante pueda verla antes de comprar.</p></section>`;
  }
  function lessonModal(lesson) {
    const L = lesson || { title: '', video_url: '', duration_min: 0, is_preview: false, content: '', attachment_media: 0, attachment_url: '' };
    const m = openModal(lesson ? 'Editar lección' : 'Nueva lección', `<div class="form-stack lesson-form">
      <label>Título<input name="title" value="${esc(L.title)}" required maxlength="200" placeholder="Ej. Introducción al color"></label>
      <label>Vídeo<div class="copy-row"><input name="video_url" value="${esc(L.video_url)}" placeholder="https://youtu.be/… · https://vimeo.com/… · o elige un MP4"><button type="button" class="button" data-pick-video>Biblioteca</button></div><small>Admite YouTube, Vimeo o un vídeo MP4/WebM subido a la biblioteca.</small></label>
      <div class="price-row"><label>Duración (minutos)<input name="duration_min" type="number" min="0" max="1000" value="${L.duration_min || ''}"></label>
        <label class="tbf-toggle preview-toggle"><input type="checkbox" name="is_preview" ${L.is_preview ? 'checked' : ''}><span></span>Vista previa gratis</label></div>
      <div><span class="field-label">Contenido de la lección</span>${richEditor('content', L.content, 'Notas, explicación, enlaces o ejercicios…')}</div>
      <div><span class="field-label">Material descargable (opcional)</span><div class="row-btns"><span class="att-name muted">${L.attachment_url ? esc(L.attachment_url.split('/').pop()) : 'Ninguno'}</span><button type="button" class="button" data-pick-att>Elegir archivo</button>${L.attachment_media ? '<button type="button" class="button-link delete" data-att-rm>Quitar</button>' : ''}</div></div>
    </div>`, { wide: false, footer: '<button class="button" data-close-m>Cancelar</button><button class="button button-primary" data-save-lesson>Guardar lección</button>' });
    $('.modal', m.el).classList.add('lesson-modal');
    bindRich(m.el);
    let att = L.attachment_media || 0;
    $('[data-close-m]', m.el).onclick = m.close;
    $('[data-pick-video]', m.el).onclick = () => openMediaModal({ title: 'Elegir vídeo', button: 'Usar este vídeo', type: 'video', onSelect: (md) => { $('[name="video_url"]', m.el).value = md.url; } });
    $('[data-pick-att]', m.el).onclick = () => openMediaModal({ title: 'Material descargable', button: 'Adjuntar', type: '', onSelect: (md) => { att = md.id; $('.att-name', m.el).textContent = md.original_name; } });
    const rm = $('[data-att-rm]', m.el); if (rm) rm.onclick = () => { att = 0; $('.att-name', m.el).textContent = 'Ninguno'; rm.remove(); };
    $('[data-save-lesson]', m.el).onclick = async () => {
      const body = { title: $('[name="title"]', m.el).value, video_url: $('[name="video_url"]', m.el).value.trim(), duration_min: Number($('[name="duration_min"]', m.el).value) || 0,
        is_preview: $('[name="is_preview"]', m.el).checked, content: richValue(m.el, 'content'), attachment_media: att };
      if (!body.title.trim()) return toast('La lección necesita un título.', 'error');
      try {
        if (lesson) await api('PUT', '/api/lessons/' + lesson.id, body); else await api('POST', `/api/courses/${id}/lessons`, body);
        m.close(); Object.assign(C, await api('GET', '/api/courses/' + id)); toast('Lección guardada.'); render();
      } catch (e) { errToast(e); }
    };
  }
  async function reorder(ids) {
    try { await api('PUT', `/api/courses/${id}/lessons/order`, { ids }); C.lessons.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); render(); } catch (e) { errToast(e); }
  }
  // ---- alumnos ----
  async function loadStudents() {
    const box = $('.course-main', root);
    const list = await api('GET', `/api/courses/${id}/students`);
    if (tab !== 'students') return;
    box.innerHTML = `<section class="card-box"><div class="box-head"><h3>Alumnos inscritos</h3>
      <form class="search-box" data-enroll><input name="who" placeholder="Correo o usuario" required><button class="button">Inscribir</button></form></div>
      ${list.length ? `<table class="list-table"><thead><tr><th class="column-primary">Alumno</th><th>Origen</th><th>Progreso</th><th>Desde</th><th></th></tr></thead><tbody>
      ${list.map((s) => `<tr data-uid="${s.id}"><td class="column-primary"><div class="user-cell"><span class="avatar">${initial(s.display_name || s.login)}</span><div><b>${esc(s.display_name || s.login)}</b><br><span class="muted">${esc(s.email)}</span></div></div></td>
        <td>${PROVIDER_LBL[s.source] || esc(s.source)}</td><td><div class="mini-progress"><i style="width:${s.progress.pct}%"></i></div><small>${s.progress.done}/${s.progress.total} · ${s.progress.pct}%</small></td>
        <td>${fmtDate(s.created)}</td><td><button class="button-link delete" data-unenroll>Quitar acceso</button></td></tr>`).join('')}</tbody></table>`
        : '<div class="empty-state small"><p>Todavía no hay alumnos inscritos.</p></div>'}</section>`;
    $('[data-enroll]', box).addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('POST', `/api/courses/${id}/students`, { who: e.target.who.value.trim() }); toast('Alumno inscrito.'); C.students++; render(); } catch (err) { errToast(err); }
    });
  }
  root.addEventListener('input', () => { dirty = true; });
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-save],[data-del-course],[data-cover],[data-cover-rm],[data-add-lesson],[data-edit-lesson],[data-del-lesson],[data-move-l],[data-unenroll]');
    if (!t) return;
    e.preventDefault();
    const li = t.closest('[data-lid]'); const lesson = li && C.lessons.find((l) => l.id === Number(li.dataset.lid));
    if (t.dataset.tab) { if (dirty && tab === 'content' && !confirm('Hay cambios sin guardar en el contenido. ¿Cambiar de pestaña igualmente?')) return; tab = t.dataset.tab; dirty = false; history.replaceState(null, '', `#/course/${id}?tab=${tab}`); lastHash = location.hash; render(); }
    else if (t.matches('[data-save]')) save();
    else if (t.matches('[data-del-course]')) { if (confirm('¿Borrar este curso y todas sus lecciones? Esta acción no se puede deshacer.')) { try { await api('DELETE', '/api/courses/' + id); dirty = false; toast('Curso borrado.'); location.hash = '#/courses'; } catch (err) { errToast(err); } } }
    else if (t.matches('[data-cover]')) openMediaModal({ title: 'Portada del curso', button: 'Usar como portada', onSelect: (m) => { C.cover_media = m.id; C.cover_url = m.url; dirty = true; render(); } });
    else if (t.matches('[data-cover-rm]')) { C.cover_media = 0; C.cover_url = ''; dirty = true; render(); }
    else if (t.matches('[data-add-lesson]')) lessonModal(null);
    else if (t.matches('[data-edit-lesson]')) lessonModal(lesson);
    else if (t.matches('[data-del-lesson]')) { if (confirm(`¿Borrar la lección «${lesson.title}»?`)) { await api('DELETE', '/api/lessons/' + lesson.id).catch(errToast); C.lessons = C.lessons.filter((l) => l !== lesson); toast('Lección borrada.'); render(); } }
    else if (t.dataset.moveL) { const ids = C.lessons.map((l) => l.id); const i = ids.indexOf(lesson.id); const j = i + Number(t.dataset.moveL); [ids[i], ids[j]] = [ids[j], ids[i]]; reorder(ids); }
    else if (t.matches('[data-unenroll]')) { const uid = t.closest('[data-uid]').dataset.uid; if (confirm('¿Quitar el acceso a este alumno?')) { await api('DELETE', `/api/courses/${id}/students/${uid}`).catch(errToast); C.students--; render(); } }
  });
  // Reordenar lecciones arrastrando
  let dragId = null;
  root.addEventListener('dragstart', (e) => { const li = e.target.closest('[data-lid]'); if (li) { dragId = Number(li.dataset.lid); li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; } });
  root.addEventListener('dragover', (e) => { if (dragId && e.target.closest('[data-lid]')) e.preventDefault(); });
  root.addEventListener('drop', (e) => {
    const li = e.target.closest('[data-lid]'); if (!dragId || !li) return;
    e.preventDefault();
    const ids = C.lessons.map((l) => l.id).filter((x) => x !== dragId);
    const r = li.getBoundingClientRect(); let idx = ids.indexOf(Number(li.dataset.lid)); if (e.clientY > r.top + r.height / 2) idx++;
    ids.splice(idx, 0, dragId); dragId = null; reorder(ids);
  });
  root.addEventListener('dragend', () => { dragId = null; $$('.dragging', root).forEach((x) => x.classList.remove('dragging')); });
  bindRich(root);
  render();
  return { isDirty: () => dirty };
}

// ================= ventas =================
async function Orders(q) {
  const root = mount();
  const data = await api('GET', '/api/orders?' + new URLSearchParams({ status: q.status || '' }));
  const status = q.status || 'all';
  root.innerHTML = `<div class="page-head"><h1>Ventas</h1></div>
    <div class="stat-row">${data.totals.length ? data.totals.map((t) => `<div class="stat"><span class="stat-ico">${icon('cart')}</span><b>${esc(t.label)}</b><span>${t.n} ${t.n === 1 ? 'venta' : 'ventas'} · ${t.currency}</span></div>`).join('') : `<div class="stat"><span class="stat-ico">${icon('cart')}</span><b>0</b><span>ventas todavía</span></div>`}
      <div class="stat"><span class="stat-ico">${icon('bell')}</span><b>${data.counts.pending || 0}</b><span>pendientes</span></div></div>
    <div class="list-head"><ul class="subsubsub">${[['all', 'Todas'], ['paid', 'Pagadas'], ['pending', 'Pendientes'], ['failed', 'Fallidas']].map(([k, l]) => `<li><a href="${qs('#/orders', { status: k === 'all' ? '' : k })}" class="${status === k ? 'current' : ''}">${l} <span class="count">(${k === 'all' ? Object.values(data.counts).reduce((a, b) => a + b, 0) : data.counts[k] || 0})</span></a></li>`).join('')}</ul></div>
    <table class="list-table orders-table"><thead><tr><th>Pedido</th><th class="column-primary">Curso</th><th>Alumno</th><th>Importe</th><th>Método</th><th>Estado</th><th>Fecha</th></tr></thead>
    <tbody>${data.items.map((o) => `<tr><td>#${o.id}</td><td class="column-primary"><b>${esc(o.course_title)}</b>${o.note ? `<div class="muted small">${esc(o.note)}</div>` : ''}</td><td>${esc(o.display_name || o.login || '—')}<div class="muted small">${esc(o.email)}</div></td>
      <td><b>${esc(o.amount_label)}</b></td><td>${PROVIDER_LBL[o.provider] || esc(o.provider)}${o.provider_ref ? `<div class="muted small mono" title="${esc(o.provider_ref)}">${esc(o.provider_ref.slice(0, 18))}${o.provider_ref.length > 18 ? '…' : ''}</div>` : ''}</td>
      <td><span class="order-st ${o.status}">${ORDER_ST[o.status] || esc(o.status)}</span></td><td>${fmtDateTime(o.paid_at || o.created)}</td></tr>`).join('') || '<tr class="no-items"><td colspan="7">Todavía no hay ventas.</td></tr>'}</tbody></table>`;
}

// ================= ajustes de pago =================
async function PaymentSettings(q = {}) {
  const root = mount();
  let s = await api('GET', '/api/payments/settings');
  const origin = location.origin;
  if (q.connected) toast(`¡${q.connected === 'stripe' ? 'Stripe' : 'Square'} conectado! Ya puedes cobrar tus cursos.`, 'success', 6000);
  if (q.error) toast(esc(q.error), 'error', 9000);
  if (q.connected || q.error) { history.replaceState(null, '', '#/settings/payments'); lastHash = location.hash; }
  const clears = new Set();
  const secretInput = (prov, key, label, ph) => {
    const set = s[prov][key + '_set'];
    return `<label>${label}<div class="copy-row"><input type="password" name="${prov}.${key}" autocomplete="off" placeholder="${set ? `Guardado (${esc(s[prov][key + '_hint'])}) — escribe para cambiarlo` : ph}">${set ? `<button type="button" class="button-link delete" data-clear="${prov}.${key}">Borrar</button>` : ''}</div></label>`;
  };
  const webhookBox = (prov, events) => `<div class="webhook-url"><span>URL del webhook (en el panel de ${prov === 'stripe' ? 'Stripe → Desarrolladores → Webhooks' : 'Square Developer → Webhooks'})</span>
    <div class="copy-row"><input readonly value="${origin}/webhooks/${prov}"><button type="button" class="button" data-copy="${origin}/webhooks/${prov}">Copiar</button></div><small>Eventos: ${events}</small></div>`;

  function stripeCard() {
    const c = s.stripe.connect; const ready = s.platform.stripe_ready;
    const manual = `<div class="form-stack manual-keys">
        <label>Clave publicable<input name="stripe.publishable_key" value="${esc(s.stripe.publishable_key)}" placeholder="pk_test_…" autocomplete="off"></label>
        ${secretInput('stripe', 'secret_key', 'Clave secreta', 'sk_test_…')}
        ${secretInput('stripe', 'webhook_secret', 'Secreto de firma del webhook', 'whsec_…')}
        ${webhookBox('stripe', '<code>checkout.session.completed</code>, <code>checkout.session.async_payment_succeeded</code>, <code>checkout.session.expired</code>')}</div>`;
    return `<section class="card-box form-stack provider-box">
      <div class="box-head"><h3><span class="prov-logo stripe">S</span>Stripe</h3>${c || s.stripe.secret_key_set ? `<label class="tbf-toggle"><input type="checkbox" name="stripe.enabled" ${s.stripe.enabled ? 'checked' : ''}><span></span>Activado</label>` : ''}</div>
      ${c ? `<div class="connected-box"><span class="conn-dot"></span><div><b>Conectado${c.name ? ' a ' + esc(c.name) : ''}</b><small>${esc(c.account_id)} · ${c.livemode ? 'modo real' : 'modo de prueba'} · desde ${fmtDate(c.connected_at)}</small></div></div>
          <p class="muted small">Teducas no cobra comisión: solo se aplica la tarifa de Stripe.</p>
          <div class="row-btns"><button type="button" class="button" data-test="stripe">Probar conexión</button><button type="button" class="button-link delete" data-disconnect="stripe">Desconectar</button></div>
          <p class="muted small">No hace falta configurar webhooks: los avisos de pago llegan a través de la plataforma Teducas.</p>`
        : `<button type="button" class="connect-btn stripe" data-connect="stripe" ${ready ? '' : 'disabled'}><span>Conectar con Stripe</span></button>
          <p class="muted small">${ready ? 'Inicia sesión en Stripe (o crea tu cuenta), autoriza a Teducas y volverás aquí ya conectado. Sin copiar claves.' : 'La conexión con un clic aún no está activada en este servidor (falta la configuración de plataforma de Teducas). Mientras tanto, usa las claves.'}</p>
          <details class="manual" ${!ready || s.stripe.secret_key_set ? 'open' : ''}><summary>${ready ? 'Prefiero configurar con claves' : 'Configurar con claves'}</summary>${manual}
          ${s.stripe.secret_key_set ? '<button type="button" class="button" data-test="stripe">Probar conexión</button>' : ''}</details>`}
    </section>`;
  }
  function squareCard() {
    const o = s.square.oauth; const ready = s.platform.square_ready;
    const manual = `<div class="form-stack manual-keys">
        <label>Entorno<select name="square.environment"><option value="sandbox" ${s.square.environment !== 'production' ? 'selected' : ''}>Sandbox (pruebas)</option><option value="production" ${s.square.environment === 'production' ? 'selected' : ''}>Producción</option></select></label>
        <label>ID de ubicación (Location ID)<input name="square.location_id" value="${esc(s.square.location_id)}" placeholder="L…" autocomplete="off"></label>
        ${secretInput('square', 'access_token', 'Token de acceso', 'EAAA…')}
        ${secretInput('square', 'webhook_signature_key', 'Clave de firma del webhook', 'Clave de la suscripción de webhooks')}
        ${webhookBox('square', '<code>payment.updated</code>. La URL debe coincidir exactamente con la registrada en Square.')}</div>`;
    return `<section class="card-box form-stack provider-box">
      <div class="box-head"><h3><span class="prov-logo square">■</span>Square</h3>${o || s.square.access_token_set ? `<label class="tbf-toggle"><input type="checkbox" name="square.enabled" ${s.square.enabled ? 'checked' : ''}><span></span>Activado</label>` : ''}</div>
      ${o ? `<div class="connected-box"><span class="conn-dot"></span><div><b>Conectado${o.business_name ? ' a ' + esc(o.business_name) : ''}</b><small>${esc(o.merchant_id || '')} · ${o.environment === 'production' ? 'producción' : 'sandbox'} · desde ${fmtDate(o.connected_at)}</small></div></div>
          <label>Ubicación que cobra<select name="square.oauth_location_id">${o.locations.map((l) => `<option value="${esc(l.id)}" ${l.id === o.location_id ? 'selected' : ''}>${esc(l.name)} · ${esc(l.currency)}</option>`).join('')}</select></label>
          <div class="row-btns"><button type="button" class="button" data-test="square">Probar conexión</button><button type="button" class="button-link delete" data-disconnect="square">Desconectar</button></div>
          <p class="muted small">El acceso se renueva solo. No hace falta configurar webhooks.</p>`
        : `<button type="button" class="connect-btn square" data-connect="square" ${ready ? '' : 'disabled'}><span>Conectar con Square</span></button>
          <p class="muted small">${ready ? 'Inicia sesión en Square, autoriza a Teducas y la ubicación se detectará sola.' : 'La conexión con un clic aún no está activada en este servidor (falta la configuración de plataforma de Teducas). Mientras tanto, usa las claves.'}</p>
          <details class="manual" ${!ready || s.square.access_token_set ? 'open' : ''}><summary>${ready ? 'Prefiero configurar con claves' : 'Configurar con claves'}</summary>${manual}
          ${s.square.access_token_set ? '<button type="button" class="button" data-test="square">Probar conexión</button>' : ''}</details>`}
    </section>`;
  }
  const render = () => {
    const live = s.providers.filter((p) => p !== 'demo');
    root.innerHTML = `<div class="page-head"><h1>Pagos</h1></div>
    <div class="pay-status ${live.length ? 'ok' : ''}">${live.length ? `✓ Cobrando con <b>${live.map((p) => (p === 'stripe' ? 'Stripe' : 'Square')).join(' y ')}</b>` : 'Aún no hay ninguna pasarela real conectada'}${s.providers.includes('demo') ? ' · <span class="warn">la pasarela de prueba está activa</span>' : ''}</div>
    <p class="description">Las credenciales se guardan <b>cifradas</b> y nunca se vuelven a mostrar. Los datos de las tarjetas no pasan por tu servidor: el alumno paga en la página segura de cada pasarela.</p>
    <form id="pay-form" class="pay-grid" autocomplete="off">
      ${stripeCard()}${squareCard()}
      <section class="card-box form-stack">
        <div class="box-head"><h3>General</h3></div>
        <label>Moneda por defecto de los cursos<select name="currency">${s.currencies.map((c) => `<option ${s.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="tbf-toggle"><input type="checkbox" name="demo.enabled" ${s.demo.enabled ? 'checked' : ''}><span></span>Pasarela de prueba (simula pagos sin cobrar)</label>
        <small>Útil para ensayar el flujo de compra. <b>Desactívala antes de abrir la tienda al público.</b></small>
      </section>
      <div class="pay-actions"><button class="button button-primary button-large">Guardar ajustes de pago</button></div>
    </form>
    <details class="platform-help"><summary>Datos para configurar la plataforma Teducas (solo una vez, por el equipo técnico)</summary>
      <div class="form-stack">
        <p>Para activar los botones «Conectar», el servidor necesita las credenciales de plataforma de Teducas como variables de entorno:</p>
        <ul>
          <li><b>Stripe Connect:</b> <code>STRIPE_CONNECT_CLIENT_ID</code> (ca_…), <code>STRIPE_PLATFORM_SECRET_KEY</code>, <code>STRIPE_PLATFORM_WEBHOOK_SECRET</code>. ${s.platform.stripe_ready ? '✓ configurado' : '✗ sin configurar'}</li>
          <li><b>Square OAuth:</b> <code>SQUARE_APP_ID</code>, <code>SQUARE_APP_SECRET</code>, <code>SQUARE_ENVIRONMENT</code> y <code>SQUARE_WEBHOOK_SIGNATURE_KEY</code>. ${s.platform.square_ready ? '✓ configurado' : '✗ sin configurar'}</li>
        </ul>
        <label>URL de redirección para Stripe Connect<div class="copy-row"><input readonly value="${origin}/pagos/conectar/stripe/vuelta"><button type="button" class="button" data-copy="${origin}/pagos/conectar/stripe/vuelta">Copiar</button></div></label>
        <label>URL de redirección para Square OAuth<div class="copy-row"><input readonly value="${origin}/pagos/conectar/square/vuelta"><button type="button" class="button" data-copy="${origin}/pagos/conectar/square/vuelta">Copiar</button></div></label>
        <label>URL del webhook de plataforma (Stripe: eventos de cuentas conectadas · Square: webhook de la aplicación)<div class="copy-row"><input readonly value="${origin}/webhooks/stripe"><button type="button" class="button" data-copy="${origin}/webhooks/stripe">Copiar</button></div></label>
      </div></details>`;
  };
  render();
  root.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]'); if (c) { navigator.clipboard?.writeText(c.dataset.copy); c.textContent = '¡Copiado!'; setTimeout(() => (c.textContent = 'Copiar'), 1400); return; }
    const cl = e.target.closest('[data-clear]'); if (cl) { clears.add(cl.dataset.clear); cl.closest('label').querySelector('input').placeholder = 'Se borrará al guardar'; cl.remove(); return; }
    const con = e.target.closest('[data-connect]');
    if (con) {
      con.disabled = true; con.querySelector('span').textContent = 'Abriendo…';
      try { const r = await api('POST', `/api/payments/connect/${con.dataset.connect}/start`); location.href = r.url; }
      catch (err) { errToast(err); con.disabled = false; con.querySelector('span').textContent = `Conectar con ${con.dataset.connect === 'stripe' ? 'Stripe' : 'Square'}`; }
      return;
    }
    const dis = e.target.closest('[data-disconnect]');
    if (dis) {
      const name = dis.dataset.disconnect === 'stripe' ? 'Stripe' : 'Square';
      if (!confirm(`¿Desconectar ${name}? Dejarás de poder cobrar con ${name} hasta que vuelvas a conectarlo.`)) return;
      try { s = await api('POST', `/api/payments/connect/${dis.dataset.disconnect}/disconnect`); toast(`${name} desconectado.`); render(); } catch (err) { errToast(err); }
      return;
    }
    const t = e.target.closest('[data-test]');
    if (t) {
      t.disabled = true; t.textContent = 'Probando…';
      try { const r = await api('POST', '/api/payments/test', { provider: t.dataset.test }); toast(esc(r.message), 'success', 8000); } catch (err) { errToast(err); }
      t.disabled = false; t.textContent = 'Probar conexión';
    }
  });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { stripe: {}, square: {}, demo: {} };
    for (const el of e.target.elements) {
      if (!el.name) continue;
      const [a, b] = el.name.split('.');
      const v = el.type === 'checkbox' ? el.checked : el.value;
      if (b) body[a][b] = v; else body[a] = v;
    }
    for (const k of clears) { const [a, b] = k.split('.'); body[a]['clear_' + b] = true; }
    if (!('enabled' in body.stripe) && (body.stripe.secret_key)) body.stripe.enabled = true;
    if (!('enabled' in body.square) && (body.square.access_token)) body.square.enabled = true;
    try { s = await api('PUT', '/api/payments/settings', body); clears.clear(); toast('Ajustes de pago guardados.'); render(); } catch (err) { errToast(err); }
  });
}
