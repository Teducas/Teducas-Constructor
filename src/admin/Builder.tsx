'use client';
// Constructor visual de páginas. El lienzo es un iframe (/builder-frame) que se pinta con el renderizador compartido
// (public/builder-render.js) y se edita en el propio documento; el panel, la cabecera y el historial son React.
import Link from 'next/link';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { api, ErrorNotice, Icon, Loading, Modal, useDocumentTitle, useMe, useToast, useUnsavedGuard } from './lib';
import { MediaPicker, uploadFile } from './Media';
import { RichEditor } from './Rich';
import {
  BLOCKS, BRAND, CATS, COLUMN_FIELDS, EMOJIS, PAGES, SECTION_FIELDS, STRUCTS, TBW, advFields, blockSections, cleanPasted,
  mkColumn, mkSection, mkSectionWith, mkWidget, reId, type Column, type Field, type Groups, type Layout, type Section, type Settings, type Widget,
} from './builder-data';

type TBApi = { renderLayout: (l: Layout, o?: { edit?: boolean }) => string; LABELS: Record<string, string>; esc: (s: unknown) => string };
type Tpl = { id: string; name: string; kind: 'section' | 'page'; data: Section & Layout; author?: string };
type Post = { id: number; type: string; title: string; slug: string; status: string; link: string; content?: string; builder?: Layout | null };
type Found = { node: Section | Column | Widget; kind: 'section' | 'column' | 'widget'; list: (Section | Column | Widget)[]; index: number; section: Section; column?: Column };
type Drop = { mode: 'end' } | { mode: 'section'; secId: string; before: boolean; y: number; x: number; w: number } | { mode: 'col'; colId: string; index: number; y: number; x: number; w: number };
type Payload = { kind: 'move'; id: string } | { kind: 'widget'; type: string; settings?: Settings } | { kind: 'block' | 'tpl'; id: string };

let tbLoad: Promise<TBApi> | null = null;
const loadTB = () => (tbLoad ||= new Promise<TBApi>((ok, ko) => {
  const w = window as unknown as { TB?: TBApi };
  if (w.TB) return ok(w.TB);
  const s = document.createElement('script');
  s.src = '/assets/builder-render.js';
  s.onload = () => ok(w.TB!);
  s.onerror = () => { tbLoad = null; ko(new Error('No se pudo cargar el constructor.')); };
  document.head.append(s);
}));

const STATUS: Record<string, string> = { publish: 'Publicada', future: 'Programada', draft: 'Borrador', pending: 'Pendiente', private: 'Privada' };
const SHORTCUTS = [['Ctrl + S', 'Guardar'], ['Ctrl + Z', 'Deshacer'], ['Ctrl + Y', 'Rehacer'], ['Ctrl + D', 'Duplicar el elemento seleccionado'], ['Supr', 'Eliminar el elemento seleccionado'], ['Esc', 'Quitar la selección'], ['Intro', 'Terminar de editar un título']];
const isField = (t: EventTarget | null) => !!t && ((t as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test((t as HTMLElement).tagName));

export function Builder({ id }: { id: number | null }) {
  useDocumentTitle(id ? 'Editar página' : 'Nueva página');
  const { can } = useMe();
  const [data, setData] = useState<{ post: Post | null; templates: Tpl[]; TB: TBApi } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!can('edit_pages')) { setErr('No tienes permiso para editar páginas.'); return; }
    Promise.all([id ? api<Post>('GET', '/api/posts/' + id) : null, api<Tpl[]>('GET', '/api/builder/templates').catch(() => []), loadTB()]).then(([post, templates, TB]) => {
      if (post && post.type !== 'page') throw new Error('El constructor visual solo está disponible para páginas.');
      setData({ post, templates, TB });
    }).catch((e: Error) => setErr(e.message));
  }, [id, can]);
  if (err) return <div className="wrap"><ErrorNotice message={err} /><Link className="button" href="/admin/pages">Volver a las páginas</Link></div>;
  if (!data) return <div className="wrap"><Loading /></div>;
  return <Editor {...data} />;
}

// Estado mutable del constructor (como en el panel anterior); `bump` vuelve a pintar el panel
function initState(post: Post | null, templates: Tpl[]) {
  const layout: Layout = post?.builder && Array.isArray(post.builder.sections) ? post.builder : { version: 1, meta: {}, sections: [] };
  layout.meta = { template: 'full', showTitle: false, ...(layout.meta || {}) };
  if (post && !post.builder && String(post.content || '').trim()) layout.sections = [mkSection({ pt: 64, pb: 64 }, [{ w: 100, items: [['text', { html: post.content }]] }])];
  const P = { id: post?.id || null as number | null, title: post?.title || '', slug: post?.slug || '', status: post?.status || 'draft', link: post?.link || '' };
  const snap = JSON.stringify({ l: layout, t: P.title, s: P.slug });
  return {
    layout, P, templates, saved: snap, hist: [JSON.stringify(layout)], hi: 0, saving: false,
    selId: null as string | null, sideTab: 'elements', fieldTab: 'content' as keyof Groups, addTarget: null as string | null, insertAnchor: null as string | null,
    drag: null as Payload | null, fdoc: null as Document | null, froot: null as HTMLElement | null, histTimer: 0, raf: 0,
  };
}

function Editor({ post, templates, TB }: { post: Post | null; templates: Tpl[]; TB: TBApi }) {
  const { can } = useMe();
  const { toast, error } = useToast();
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const st = useRef<ReturnType<typeof initState>>(null);
  if (!st.current) st.current = initState(post, templates);
  const S = st.current;
  const frame = useRef<HTMLIFrameElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [device, setDevice] = useState('desktop');
  const [frameTheme, setFrameTheme] = useState('dark');
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<'start' | 'shortcuts' | null>(S.layout.sections.length ? null : 'start');
  const [pick, setPick] = useState<string | null>(null);

  const snapshot = () => JSON.stringify({ l: S.layout, t: S.P.title, s: S.P.slug });
  const dirty = snapshot() !== S.saved;
  const published = ['publish', 'future', 'private'].includes(S.P.status);
  useUnsavedGuard(dirty);
  const label = (n: Found) => (n.kind === 'widget' ? TB.LABELS[(n.node as Widget).type] : n.kind === 'section' ? 'Sección' : 'Columna');

  // ---------- modelo ----------
  function find(nid: string | null): Found | null {
    if (!nid) return null;
    for (const [si, s] of S.layout.sections.entries()) {
      if (s.id === nid) return { node: s, kind: 'section', list: S.layout.sections, index: si, section: s };
      for (const [ci, c] of s.columns.entries()) {
        if (c.id === nid) return { node: c, kind: 'column', list: s.columns, index: ci, section: s, column: c };
        for (const [wi, w] of c.widgets.entries()) if (w.id === nid) return { node: w, kind: 'widget', list: c.widgets, index: wi, section: s, column: c };
      }
    }
    return null;
  }
  function pushHist() {
    const s = JSON.stringify(S.layout);
    if (s !== S.hist[S.hi]) { S.hist = S.hist.slice(0, S.hi + 1); S.hist.push(s); if (S.hist.length > 120) S.hist.shift(); S.hi = S.hist.length - 1; }
    bump();
  }
  function changed() { clearTimeout(S.histTimer); S.histTimer = window.setTimeout(pushHist, 350); bump(); }
  function restore(s: string) { S.layout = JSON.parse(s); if (!find(S.selId)) S.selId = null; renderCanvas(); bump(); }
  function undo() { pushHist(); if (S.hi > 0) restore(S.hist[--S.hi]); }
  function redo() { if (S.hi < S.hist.length - 1) restore(S.hist[++S.hi]); }
  function commit(selectId?: string | null) { renderCanvas(); changed(); if (selectId !== undefined) select(selectId, true); }

  function duplicate(nid: string | null) { const n = find(nid); if (!n) return; const copy = reId(n.node); n.list.splice(n.index + 1, 0, copy); commit(copy.id); }
  function remove(nid: string | null) {
    const n = find(nid); if (!n) return;
    if (n.kind === 'column' && n.list.length === 1) S.layout.sections.splice(find(n.section.id)!.index, 1);
    else n.list.splice(n.index, 1);
    S.selId = null; commit(null);
  }
  function moveSection(nid: string, d: number) {
    const n = find(nid); if (!n || n.kind !== 'section') return;
    const j = n.index + d; const secs = S.layout.sections; if (j < 0 || j >= secs.length) return;
    [secs[n.index], secs[j]] = [secs[j], secs[n.index]];
    commit(nid);
  }
  function setStructure(sec: Section, widths: number[]) {
    const cols = sec.columns;
    while (cols.length < widths.length) cols.push(mkColumn(widths[cols.length]));
    while (cols.length > widths.length) { const extra = cols.pop()!; cols[cols.length - 1].widgets.push(...extra.widgets); }
    cols.forEach((c, i) => { c.settings = { ...(c.settings || {}), width: widths[i] }; });
  }
  function insertSections(secs: Section[], t?: Drop) {
    let idx = S.layout.sections.length;
    if (t && t.mode === 'section') { const n = find(t.secId); if (n) idx = n.index + (t.before ? 0 : 1); }
    else if (t && t.mode === 'col') { const n = find(t.colId); if (n) idx = find(n.section.id)!.index + 1; }
    S.layout.sections.splice(idx, 0, ...secs);
  }
  function addWidget(type: string) {
    const w = mkWidget(type);
    const target = find(S.addTarget); const anchor = find(S.selId) || find(S.insertAnchor);
    if (target && target.kind === 'column') (target.node as Column).widgets.push(w);
    else if (anchor && anchor.kind === 'widget') anchor.list.splice(anchor.index + 1, 0, w);
    else if (anchor && anchor.kind === 'column') (anchor.node as Column).widgets.push(w);
    else if (anchor && anchor.kind === 'section') (anchor.node as Section).columns[0].widgets.push(w);
    else S.layout.sections.push(mkSectionWith(w));
    S.addTarget = null; S.insertAnchor = w.id;
    commit(w.id);
  }
  function addBlock(secs: Section[]) {
    const anchor = find(S.selId || S.insertAnchor);
    const idx = anchor ? find(anchor.section.id)!.index + 1 : S.layout.sections.length;
    S.layout.sections.splice(idx, 0, ...secs);
    commit(secs[0].id);
  }
  const tplData = (tid: string) => S.templates.find((x) => x.id === tid)!.data;

  // ---------- lienzo ----------
  const addZone = () => `<div class="tbe-add-zone" data-tbe-zone="end"><div class="tbe-add-btns"><button type="button" class="tbe-primary" data-tbe="new-section">＋ Añadir sección</button><button type="button" class="tbe-secondary" data-tbe="open-blocks">★ Bloques prediseñados</button></div>
    <div class="tbe-structs" hidden>${STRUCTS.map((s) => `<button type="button" data-tbe="struct" data-struct="${s.join(',')}" title="${s.length} columna${s.length > 1 ? 's' : ''}">${s.map((w) => `<i style="flex:${w}"></i>`).join('')}</button>`).join('')}</div>
    <p>o arrastra aquí un elemento o un bloque</p></div>`;
  function renderCanvas() {
    const { fdoc, froot, layout, P } = S;
    if (!fdoc || !froot) return;
    const sy = fdoc.defaultView!.scrollY;
    froot.innerHTML = (layout.meta.showTitle ? `<header class="tb-page-head"><div class="tb-container"><h1 class="tb-page-title">${TB.esc(P.title || 'Página sin título')}</h1></div></header>` : '')
      + (layout.sections.length ? '' : '<div class="tbe-empty-page"><h2>Tu página está vacía</h2><p>Añade una sección o empieza con un bloque prediseñado.</p></div>')
      + TB.renderLayout(layout, { edit: true }) + addZone();
    fdoc.defaultView!.scrollTo(0, sy);
    markSelection();
  }
  const scheduleRender = () => { cancelAnimationFrame(S.raf); S.raf = requestAnimationFrame(renderCanvas); };
  const nodeEl = (nid: string) => S.fdoc?.querySelector(`[data-tb-id="${CSS.escape(nid)}"]`);
  function markSelection() {
    S.fdoc?.querySelectorAll('.tbe-selected').forEach((e) => e.classList.remove('tbe-selected'));
    if (S.selId) nodeEl(S.selId)?.classList.add('tbe-selected');
  }
  function select(nid: string | null, scroll = false) {
    S.selId = nid && find(nid) ? nid : null;
    if (S.selId) { S.addTarget = null; S.insertAnchor = S.selId; }
    markSelection(); bump();
    if (scroll && S.selId) nodeEl(S.selId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function loadFrame() { S.froot = null; if (frame.current) frame.current.src = `/builder-frame?template=${S.layout.meta.template === 'canvas' ? 'canvas' : 'full'}`; }

  function computeDrop(e: DragEvent): Drop {
    const p = S.drag || { kind: 'file' };
    const t = (e.target as Node).nodeType === 1 ? e.target as Element : (e.target as Node).parentElement;
    if (!t || t.closest('[data-tbe-zone]') || !t.closest('#tb-root')) return { mode: 'end' };
    const secEl = t.closest<HTMLElement>('.tb-section[data-tb-id]');
    if (!secEl) return { mode: 'end' };
    const sr = secEl.getBoundingClientRect();
    const sectionMode = (): Drop => { const before = e.clientY < sr.top + sr.height / 2; return { mode: 'section', secId: secEl.dataset.tbId!, before, y: before ? sr.top : sr.bottom, x: sr.left, w: sr.width }; };
    if (p.kind === 'block' || p.kind === 'tpl') return sectionMode();
    let colEl = t.closest<HTMLElement>('.tb-col[data-tb-id]');
    if (!colEl) {
      // Fuera de una columna pero dentro de la sección: la columna más cercana, salvo en los bordes
      if (e.clientY < sr.top + 28 || e.clientY > sr.bottom - 28) return sectionMode();
      const cols = [...secEl.querySelectorAll<HTMLElement>('.tb-row > .tb-col[data-tb-id]')];
      const mid = (c: HTMLElement) => { const r = c.getBoundingClientRect(); return Math.abs(e.clientX - (r.left + r.width / 2)); };
      colEl = cols.find((c) => { const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right; }) || cols.sort((a, b) => mid(a) - mid(b))[0] || null;
      if (!colEl) return sectionMode();
    }
    const ws = [...colEl.children].filter((c) => c.classList.contains('tb-widget') && !c.classList.contains('tbe-dragging'));
    let index = ws.length;
    for (let i = 0; i < ws.length; i++) { const r = ws[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { index = i; break; } }
    const cr = colEl.getBoundingClientRect();
    const y = !ws.length ? cr.top + cr.height / 2 : index < ws.length ? ws[index].getBoundingClientRect().top - 10 : ws[ws.length - 1].getBoundingClientRect().bottom + 10;
    return { mode: 'col', colId: colEl.dataset.tbId!, index, y, x: cr.left, w: cr.width };
  }
  function showLine(t: Drop) {
    const line = S.fdoc!.querySelector<HTMLElement>('.tbe-drop-line')!; const zone = S.fdoc!.querySelector('[data-tbe-zone]');
    zone?.classList.toggle('tbe-over', t.mode === 'end');
    if (t.mode === 'end') { line.style.display = 'none'; return; }
    const win = S.fdoc!.defaultView!;
    Object.assign(line.style, { display: 'block', top: t.y + win.scrollY - 2 + 'px', left: t.x + win.scrollX + 'px', width: t.w + 'px' });
  }
  function hideLine() {
    const line = S.fdoc?.querySelector<HTMLElement>('.tbe-drop-line'); if (line) line.style.display = 'none';
    S.fdoc?.querySelector('[data-tbe-zone]')?.classList.remove('tbe-over');
  }
  function applyDrop(p: Payload, t: Drop) {
    if (p.kind === 'move') {
      const src = find(p.id); if (!src) return;
      if (t.mode === 'col') {
        const dest = find(t.colId); if (!dest) return;
        let idx = t.index;
        src.list.splice(src.index, 1);
        if (dest.node === src.column && src.index < idx) idx--;
        (dest.node as Column).widgets.splice(Math.max(0, idx), 0, src.node as Widget);
      } else { src.list.splice(src.index, 1); insertSections([mkSectionWith(src.node as Widget)], t); }
      commit(src.node.id);
    } else if (p.kind === 'widget') {
      const w = mkWidget(p.type, p.settings);
      const dest = t.mode === 'col' && find(t.colId);
      if (dest) (dest.node as Column).widgets.splice(t.mode === 'col' ? t.index : 0, 0, w); else insertSections([mkSectionWith(w)], t);
      commit(w.id);
    } else {
      const secs = p.kind === 'block' ? blockSections(p.id) : [reId(tplData(p.id) as Section)];
      insertSections(secs, t); commit(secs[0].id);
    }
  }
  function frameAction(act: string, el: HTMLElement) {
    const hid = el.closest<HTMLElement>('[data-tb-id]')?.dataset.tbId || null;
    if (act === 'dup') duplicate(hid);
    else if (act === 'del') remove(hid);
    else if (act === 'sec-up') moveSection(hid!, -1);
    else if (act === 'sec-down') moveSection(hid!, 1);
    else if (act === 'select-sec' || act === 'select-col') select(hid);
    else if (act === 'save-tpl') saveTemplate('section', find(hid)!.node as Section);
    else if (act === 'add-section-before') { const n = find(hid)!; const s = mkSection({}, [{ w: 100 }]); S.layout.sections.splice(n.index, 0, s); S.addTarget = s.columns[0].id; S.selId = null; S.sideTab = 'elements'; commit(); }
    else if (act === 'add-here') { S.addTarget = hid; S.selId = null; S.sideTab = 'elements'; markSelection(); bump(); }
    else if (act === 'new-section') { const s = el.closest('[data-tbe-zone]')!.querySelector<HTMLElement>('.tbe-structs')!; s.hidden = !s.hidden; }
    else if (act === 'struct') {
      const s = mkSection({}, el.dataset.struct!.split(',').map((w) => ({ w: Number(w) })));
      S.layout.sections.push(s); S.addTarget = s.columns[0].id; S.selId = null; S.sideTab = 'elements'; commit();
      nodeEl(s.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else if (act === 'open-blocks') { S.sideTab = 'blocks'; select(null); }
  }
  function bindFrame(fdoc: Document) {
    fdoc.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('a')) e.preventDefault();
      const act = t.closest<HTMLElement>('[data-tbe]');
      if (act) { e.preventDefault(); e.stopPropagation(); H.current.frameAction(act.dataset.tbe!, act); return; }
      const el = t.closest<HTMLElement>('#tb-root [data-tb-id]');
      if (el) { if (el.dataset.tbId !== S.selId) H.current.select(el.dataset.tbId!); }
      else if (!t.closest('#tb-root')) H.current.toast('La cabecera y el pie se editan en Diseño → Estudio de diseño y Menús.', 'info', 3500);
      else H.current.select(null);
    }, true);
    fdoc.addEventListener('submit', (e) => e.preventDefault(), true);
    fdoc.addEventListener('focusin', (e) => {
      const ed = (e.target as HTMLElement).closest('[data-tb-field]'); if (!ed) return;
      const w = ed.closest<HTMLElement>('[data-tb-id]'); if (w && w.dataset.tbId !== S.selId) H.current.select(w.dataset.tbId!);
    });
    fdoc.addEventListener('input', (e) => {
      const ed = (e.target as HTMLElement).closest<HTMLElement>('[data-tb-field]'); if (!ed) return;
      const n = H.current.find(ed.closest<HTMLElement>('[data-tb-id]')!.dataset.tbId!); if (!n) return;
      const html = ed.innerHTML === '<br>' ? '' : ed.innerHTML;
      n.node.settings[ed.dataset.tbField!] = html;
      H.current.changed();
    });
    fdoc.addEventListener('keydown', (e) => {
      const ed = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tb-field]');
      if (ed) {
        if (e.key === 'Enter' && ed.dataset.tbField !== 'html' && !e.shiftKey) { e.preventDefault(); ed.blur(); return; }
        if (e.key === 'Escape') { ed.blur(); return; }
      }
      H.current.onKey(e);
    });
    fdoc.addEventListener('paste', (e) => {
      const ed = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tb-field]'); if (!ed) return;
      e.preventDefault();
      const html = e.clipboardData!.getData('text/html'); const text = e.clipboardData!.getData('text/plain');
      if (ed.dataset.tbField === 'html' && html) fdoc.execCommand('insertHTML', false, cleanPasted(html));
      else fdoc.execCommand('insertText', false, text);
    });
    fdoc.addEventListener('dragstart', (e) => {
      const h = (e.target as HTMLElement).closest?.('[data-tbe-drag]'); if (!h) return;
      const w = h.closest<HTMLElement>('[data-tb-id]')!;
      S.drag = { kind: 'move', id: w.dataset.tbId! };
      e.dataTransfer!.setData('text/plain', 'tb-move'); e.dataTransfer!.effectAllowed = 'move';
      try { e.dataTransfer!.setDragImage(w, 24, 24); } catch { /* */ }
      setTimeout(() => w.classList.add('tbe-dragging'), 0);
    });
    fdoc.addEventListener('dragover', (e) => {
      if (!S.drag && !e.dataTransfer!.types.includes('Files')) return;
      e.preventDefault(); H.current.showLine(H.current.computeDrop(e));
    });
    fdoc.addEventListener('dragleave', (e) => { if (!e.relatedTarget) H.current.hideLine(); });
    fdoc.addEventListener('drop', async (e) => {
      const t = H.current.computeDrop(e); H.current.hideLine();
      if (S.drag) { e.preventDefault(); const p = S.drag; S.drag = null; H.current.applyDrop(p, t); return; }
      const file = [...e.dataTransfer!.files].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      try { H.current.toast('Subiendo imagen…', 'info', 1500); const m = await uploadFile(file); H.current.applyDrop({ kind: 'widget', type: 'image', settings: { src: m.url, alt: m.alt || '' } }, t); }
      catch (err) { H.current.error(err); }
    });
    fdoc.addEventListener('dragend', () => { S.drag = null; H.current.hideLine(); fdoc.querySelectorAll('.tbe-dragging').forEach((x) => x.classList.remove('tbe-dragging')); });
  }
  function onFrameLoad() {
    const fdoc = frame.current?.contentDocument; const froot = fdoc?.getElementById('tb-root');
    if (!fdoc || !froot) return;
    S.fdoc = fdoc; S.froot = froot;
    const line = fdoc.createElement('div'); line.className = 'tbe-drop-line'; fdoc.body.append(line);
    setFrameTheme(fdoc.documentElement.dataset.theme || 'dark');
    bindFrame(fdoc); renderCanvas();
  }

  // ---------- inspector ----------
  function groupsFor(n: Found): Groups {
    if (n.kind === 'section') return SECTION_FIELDS;
    if (n.kind === 'column') return COLUMN_FIELDS;
    const d = TBW[(n.node as Widget).type];
    return { content: d.content, style: d.style, advanced: advFields(true) };
  }
  function setSetting(key: string, value: unknown) {
    const n = find(S.selId); if (!n) return;
    n.node.settings = n.node.settings || {};
    n.node.settings[key] = value;
    scheduleRender(); changed();
  }

  // ---------- plantillas, guardado e importación ----------
  function applyPageTemplate(pid: string) {
    const secs = pid.startsWith('tpl:') ? reId(tplData(pid.slice(4)) as Layout).sections : PAGES.find((p) => p.id === pid)!.blocks.flatMap(blockSections);
    if (S.layout.sections.length && !confirm('Esto reemplazará todo el contenido actual de la página. ¿Continuar?')) return;
    S.layout.sections = secs; S.selId = null; commit(null);
    S.fdoc?.defaultView?.scrollTo(0, 0);
  }
  async function saveTemplate(kind: 'section' | 'page', data?: Section) {
    const name = prompt(kind === 'page' ? 'Nombre para la plantilla de página' : 'Nombre para la sección guardada', kind === 'page' ? S.P.title || 'Mi página' : 'Mi sección');
    if (!name) return;
    try {
      const t = await api<Tpl>('POST', '/api/builder/templates', { name, kind, data: kind === 'page' ? { version: 1, meta: S.layout.meta, sections: S.layout.sections } : data });
      S.templates.unshift(t);
      toast(<>Plantilla «{name}» guardada. La encontrarás en <b>Bloques</b>.</>);
      bump();
    } catch (e) { error(e); }
  }
  async function deleteTemplate(tid: string) {
    if (!confirm('¿Borrar esta plantilla guardada?')) return;
    try { await api('DELETE', '/api/builder/templates/' + tid); S.templates = S.templates.filter((x) => x.id !== tid); bump(); } catch (e) { error(e); }
  }
  async function save(status: string) {
    if (S.saving) return;
    S.saving = true; bump();
    const { P } = S; const before = P.status;
    try {
      const body = { type: 'page', title: P.title || 'Página sin título', slug: P.slug, status, builder: S.layout };
      const p = P.id ? await api<Post>('PUT', '/api/posts/' + P.id, body) : await api<Post>('POST', '/api/posts', body);
      const wasNew = !P.id;
      Object.assign(P, { id: p.id, status: p.status, slug: p.slug, link: p.link, title: p.title });
      if (wasNew) window.history.replaceState(null, '', `/admin/builder/${p.id}`);
      S.saved = snapshot();
      const view = <> <a href={p.link} target="_blank" rel="noopener">Ver página</a></>;
      toast(p.status === 'publish' ? <>{before === 'publish' ? 'Página actualizada.' : '¡Página publicada!'}{view}</> : p.status === 'pending' ? 'Enviada a revisión.' : p.status === 'private' ? <>Página privada guardada.{view}</> : 'Borrador guardado.');
    } catch (e) { error(e); } finally { S.saving = false; bump(); }
  }
  function preview() {
    const f = document.createElement('form');
    f.method = 'post'; f.action = '/preview'; f.target = '_blank';
    for (const [k, v] of Object.entries({ title: S.P.title, type: 'page', builder: JSON.stringify(S.layout), id: S.P.id || 0 })) {
      const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = String(v); f.append(i);
    }
    document.body.append(f); f.submit(); f.remove();
  }
  function exportJson() {
    const blob = new Blob([JSON.stringify({ teducas_builder: 1, title: S.P.title, exported: new Date().toISOString(), layout: S.layout }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = (S.P.slug || 'pagina') + '.teducas.json';
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function importJson(file: File | undefined) {
    if (!file) return;
    try {
      let data: { layout?: Layout; title?: string } & Partial<Layout>;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('El archivo no es un JSON válido.'); }
      const l = data.layout || data;
      if (!l || !Array.isArray(l.sections)) throw new Error('El archivo no contiene un diseño de Teducas.');
      if (S.layout.sections.length && !confirm('El diseño importado reemplazará el contenido actual. ¿Continuar?')) return;
      S.layout = { version: 1, meta: { template: 'full', showTitle: false, ...(l.meta || {}) }, sections: l.sections.map(reId) };
      if (!S.P.title && data.title) S.P.title = data.title;
      S.selId = null; loadFrame(); changed();
      toast('Diseño importado. Recuerda guardar la página.');
    } catch (e) { error(e); }
  }
  function headerAction(act: string) {
    setMore(act === 'more' ? !more : false);
    if (act === 'undo') undo();
    else if (act === 'redo') redo();
    else if (act === 'frame-theme' && S.fdoc) {
      // Vista previa del lienzo en el otro modo (no cambia la preferencia de los visitantes)
      const next = S.fdoc.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      S.fdoc.documentElement.dataset.theme = next; setFrameTheme(next);
      toast(`Lienzo en modo ${next === 'light' ? 'claro' : 'oscuro'}`, 'info', 1500);
    }
    else if (act === 'page-tab' || act === 'layers-tab') { S.sideTab = act === 'page-tab' ? 'page' : 'layers'; select(null); }
    else if (act === 'preview') preview();
    else if (act === 'save-draft') save(S.P.status === 'pending' ? 'pending' : 'draft');
    else if (act === 'publish') save(published ? S.P.status : can('publish') ? 'publish' : 'pending');
    else if (act === 'unpublish') { if (confirm('¿Despublicar esta página? Dejará de verse en el sitio.')) save('draft'); }
    else if (act === 'view-page') { if (S.P.id && S.P.link) window.open(S.P.link, '_blank'); else toast('Guarda la página primero.', 'info'); }
    else if (act === 'save-page-tpl') saveTemplate('page');
    else if (act === 'choose-template') setModal('start');
    else if (act === 'export') exportJson();
    else if (act === 'import') importInput.current?.click();
    else if (act === 'shortcuts') setModal('shortcuts');
  }
  function onKey(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey; const k = (e.key || '').toLowerCase();
    if (mod && k === 's') { e.preventDefault(); headerAction(published ? 'publish' : 'save-draft'); return; }
    if (isField(e.target) || document.querySelector('.modal-backdrop')) return;
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && k === 'y') { e.preventDefault(); redo(); }
    else if (mod && k === 'd' && S.selId) { e.preventDefault(); duplicate(S.selId); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && S.selId) { e.preventDefault(); remove(S.selId); }
    else if (e.key === 'Escape' && S.selId) select(null);
  }

  // Los oyentes del documento y del iframe llaman siempre a la versión actual de estas funciones
  const H = useRef({ onKey, select, find, changed, frameAction, computeDrop, showLine, hideLine, applyDrop, toast, error });
  H.current = { onKey, select, find, changed, frameAction, computeDrop, showLine, hideLine, applyDrop, toast, error };
  useEffect(() => {
    document.body.classList.add('fullscreen');
    const k = (e: KeyboardEvent) => H.current.onKey(e);
    document.addEventListener('keydown', k);
    loadFrame();
    return () => { document.removeEventListener('keydown', k); document.body.classList.remove('fullscreen'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- vista ----------
  const n = find(S.selId);
  const undoOff = S.hi <= 0 && JSON.stringify(S.layout) === S.hist[0];
  const dragFrom = (p: Payload) => (e: React.DragEvent) => { S.drag = p; e.dataTransfer.setData('text/plain', 'tb'); e.dataTransfer.effectAllowed = 'copy'; };
  const onEnter = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
  const pages = [...S.templates.filter((t) => t.kind === 'page').map((t) => ({ id: 'tpl:' + t.id, name: t.name, desc: 'Plantilla guardada', thumb: t.data.sections })),
    ...PAGES.filter((pg) => pg.blocks.length).map((pg) => ({ id: pg.id, name: pg.name, desc: pg.desc, thumb: pg.blocks.flatMap(blockSections) }))];

  let panel: ReactNode;
  if (n) {
    const groups = groupsFor(n);
    if (!groups[S.fieldTab]?.length) S.fieldTab = 'content';
    const crumbs = [['Sección', n.section.id], n.column && n.section.columns.length > 1 && ['Columna', n.column.id], n.kind === 'widget' && [label(n), n.node.id]].filter(Boolean) as [string, string][];
    panel = <>
      <div className="tbi-head"><button className="icon-btn" title="Volver a los elementos (Esc)" aria-label="Volver a los elementos" onClick={() => select(null)}><Icon name="left" /></button>
        <span className="tbi-ico"><Icon name={n.kind === 'widget' ? TBW[(n.node as Widget).type].icon : n.kind === 'section' ? 'section' : 'layers'} /></span>
        <div className="tbi-name"><small>Editando</small><b>{label(n)}</b></div>
        <span className="tbi-actions"><button className="icon-btn sm" title="Duplicar (Ctrl+D)" aria-label="Duplicar" onClick={() => duplicate(S.selId)}><Icon name="copy" /></button><button className="icon-btn sm" title="Eliminar (Supr)" aria-label="Eliminar" onClick={() => remove(S.selId)}><Icon name="trash" /></button></span></div>
      {crumbs.length > 1 && <nav className="tbi-crumb">{crumbs.map(([l, cid], i) => <span key={cid}>{i ? <span>›</span> : null}<button className={cid === n.node.id ? 'current' : ''} onClick={() => select(cid, true)}>{l}</button></span>)}</nav>}
      <div className="tbi-tabs">{([['content', 'Contenido'], ['style', 'Estilo'], ['advanced', 'Avanzado']] as const).filter(([k]) => groups[k]?.length).map(([k, l]) => <button key={k} className={S.fieldTab === k ? 'active' : ''} onClick={() => { S.fieldTab = k; bump(); }}>{l}</button>)}</div>
      <div className="tbi-fields">{groups[S.fieldTab]!.map((f) => <FieldView key={n.node.id + f.key} f={f} n={n} set={setSetting} onPick={setPick} onStruct={(w) => { setStructure(n.node as Section, w); commit(n.node.id); }} />)}</div>
    </>;
  } else {
    const target = find(S.addTarget); const anchor = find(S.insertAnchor);
    const q = search.trim().toLowerCase();
    const tabs = [['elements', 'Elementos', 'plus'], ['blocks', 'Bloques', 'star'], ['page', 'Página', 'pages'], ['layers', 'Capas', 'layers']];
    let body: ReactNode;
    if (S.sideTab === 'elements') body = <>
      <input className="tbp-search" type="search" placeholder="Buscar elemento…" aria-label="Buscar elemento" value={search} onChange={(e) => setSearch(e.target.value)} />
      {target ? <div className="tbp-note"><span>Añadiendo en la <b>columna seleccionada</b></span><button className="button-link" onClick={() => { S.addTarget = null; S.insertAnchor = null; bump(); }}>Cancelar</button></div>
        : anchor ? <div className="tbp-note"><span>Se añadirá después de <b>{label(anchor)}</b></span><button className="button-link" onClick={() => { S.addTarget = null; S.insertAnchor = null; bump(); }}>Al final</button></div>
        : <p className="tbp-hint">Arrastra un elemento al lienzo o haz clic para añadirlo al final.</p>}
      {CATS.map(([c, title]) => {
        const items = Object.entries(TBW).filter(([type, d]) => d.cat === c && (!q || TB.LABELS[type].toLowerCase().includes(q)));
        return items.length ? <div key={c} className="tbp-cat"><h4>{title}</h4><div className="tbp-grid">{items.map(([type, d]) => (
          <button key={type} className="tbp-widget" draggable onDragStart={dragFrom({ kind: 'widget', type })} onDragEnd={() => { S.drag = null; hideLine(); }} onClick={() => addWidget(type)}><Icon name={d.icon} /><span>{TB.LABELS[type]}</span></button>
        ))}</div></div> : null;
      })}
    </>;
    else if (S.sideTab === 'blocks') {
      const mine = S.templates.filter((t) => t.kind === 'section');
      body = <>
        <p className="tbp-hint">Haz clic para insertar un bloque o arrástralo al lugar exacto del lienzo.</p>
        {mine.length > 0 && <><h4 className="tbp-h">Mis secciones guardadas</h4><div className="tbp-blocks">{mine.map((t) => (
          <div key={t.id} className="tbp-block" draggable role="button" tabIndex={0} onDragStart={dragFrom({ kind: 'tpl', id: t.id })} onDragEnd={() => { S.drag = null; hideLine(); }} onClick={() => addBlock([reId(t.data as Section)])} onKeyDown={onEnter(() => addBlock([reId(t.data as Section)]))}>
            <Thumb sections={[t.data]} /><div className="tbp-block-info"><b>{t.name}</b><small>{t.author || ''}</small></div>
            <button className="icon-btn sm" title="Borrar plantilla" aria-label="Borrar plantilla" onClick={(e) => { e.stopPropagation(); deleteTemplate(t.id); }}><Icon name="trash" /></button></div>
        ))}</div></>}
        <h4 className="tbp-h">Bloques prediseñados</h4>
        <div className="tbp-blocks">{BLOCKS.map((b) => (
          <div key={b.id} className="tbp-block" draggable role="button" tabIndex={0} onDragStart={dragFrom({ kind: 'block', id: b.id })} onDragEnd={() => { S.drag = null; hideLine(); }} onClick={() => addBlock(b.make())} onKeyDown={onEnter(() => addBlock(b.make()))}>
            <Thumb sections={b.make()} /><div className="tbp-block-info"><b>{b.name}</b><small>{b.desc}</small></div></div>
        ))}</div>
        <h4 className="tbp-h">Páginas completas</h4>
        <div className="tbp-blocks">{pages.map((pg) => (
          <div key={pg.id} className="tbp-block" role="button" tabIndex={0} onClick={() => applyPageTemplate(pg.id)} onKeyDown={onEnter(() => applyPageTemplate(pg.id))}>
            <Thumb sections={pg.thumb} /><div className="tbp-block-info"><b>{pg.name}</b><small>{pg.desc}</small></div>
            {pg.id.startsWith('tpl:') && <button className="icon-btn sm" title="Borrar plantilla" aria-label="Borrar plantilla" onClick={(e) => { e.stopPropagation(); deleteTemplate(pg.id.slice(4)); }}><Icon name="trash" /></button>}</div>
        ))}</div>
      </>;
    } else if (S.sideTab === 'page') body = (
      <div className="form-stack tbp-page">
        <label>Título de la página<input value={S.P.title} placeholder="Ej. Curso de diseño" onChange={(e) => { S.P.title = e.target.value; if (S.layout.meta.showTitle) scheduleRender(); changed(); }} /></label>
        <label>Dirección<div className="tbp-slug"><span>/</span><input value={S.P.slug} placeholder="se genera del título" onChange={(e) => { S.P.slug = e.target.value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9-]+/g, '-'); changed(); }} /></div></label>
        <div className="tbp-kv"><span>Estado</span><b>{STATUS[S.P.status] || 'Borrador'}</b></div>
        <label>Plantilla de la página<select value={S.layout.meta.template === 'canvas' ? 'canvas' : 'full'} onChange={(e) => { S.layout.meta.template = e.target.value; loadFrame(); changed(); }}><option value="full">Con cabecera y pie del sitio</option><option value="canvas">Lienzo en blanco (sin cabecera ni pie)</option></select>
          <small>El lienzo en blanco es ideal para landings de campañas.</small></label>
        <label className="tbf-toggle"><input type="checkbox" checked={!!S.layout.meta.showTitle} onChange={(e) => { S.layout.meta.showTitle = e.target.checked; renderCanvas(); changed(); }} /><span></span>Mostrar el título encima del contenido</label>
        <div className="tbp-actions">
          {S.P.link && S.P.id && <a className="button" href={S.P.link} target="_blank" rel="noopener"><Icon name="external" />Ver página</a>}
          <button className="button" onClick={() => saveTemplate('page')}><Icon name="star" />Guardar como plantilla</button>
          <button className="button" onClick={exportJson}><Icon name="download" />Exportar</button>
          <button className="button" onClick={() => importInput.current?.click()}><Icon name="upload" />Importar</button>
        </div>
        {published && <button className="button-link" onClick={() => headerAction('unpublish')}>Pasar a borrador</button>}
      </div>
    );
    else body = !S.layout.sections.length ? <p className="tbp-hint">La página aún no tiene secciones.</p> : <>
      <p className="tbp-hint">Haz clic para seleccionar. Usa las flechas para reordenar las secciones.</p>
      <ul className="tbl">{S.layout.sections.map((s, i) => (
        <li key={s.id}><div className="tbl-row sec"><button onClick={() => select(s.id, true)}><Icon name="section" />Sección {i + 1}</button>
          <span className="tbl-tools"><button className="icon-btn sm" disabled={i === 0} title="Subir" aria-label="Subir" onClick={() => { moveSection(s.id, -1); select(null); }}><Icon name="up" /></button><button className="icon-btn sm" disabled={i === S.layout.sections.length - 1} title="Bajar" aria-label="Bajar" onClick={() => { moveSection(s.id, 1); select(null); }}><Icon name="down" /></button></span></div>
          <ul>{s.columns.map((c, ci) => (
            <li key={c.id}><div className="tbl-row col"><button onClick={() => select(c.id, true)}>Columna {ci + 1}</button></div>
              <ul>{c.widgets.map((w) => { const t = String(w.settings.text || w.settings.title || w.settings.label || w.settings.name || w.settings.html || w.settings.items || '').replace(/<[^>]+>/g, ' ').trim(); return (
                <li key={w.id}><div className="tbl-row w"><button onClick={() => select(w.id, true)}><Icon name={TBW[w.type].icon} />{TB.LABELS[w.type]}{t && <small>{t.slice(0, 32)}</small>}</button></div></li>
              ); })}</ul></li>
          ))}</ul></li>
      ))}</ul>
    </>;
    panel = <>
      <div className="tbp-tabs">{tabs.map(([k, l, i]) => <button key={k} className={S.sideTab === k ? 'active' : ''} onClick={() => { S.sideTab = k; bump(); }}><Icon name={i} /><span>{l}</span></button>)}</div>
      <div className="tbp-body">{body}</div>
    </>;
  }

  const startOpts = [...PAGES.map((p) => ({ id: p.id, name: p.name, desc: p.desc, thumb: p.blocks.flatMap(blockSections) })),
    ...S.templates.filter((t) => t.kind === 'page').map((t) => ({ id: 'tpl:' + t.id, name: t.name, desc: 'Plantilla guardada', thumb: t.data.sections }))];

  return (
    <div className="tb-app" onClick={(e) => { if (!(e.target as HTMLElement).closest('.dropdown')) setMore(false); }}>
      <header className="tb-top">
        <div className="tb-top-l">
          <Link className="tb-back" href="/admin/pages" title="Salir del constructor" aria-label="Salir del constructor"><span className="brand-mark" /></Link>
          <button className="tb-title-btn" title="Ajustes de la página" onClick={() => headerAction('page-tab')}><span className="tb-title-text">{S.P.title || 'Página sin título'}</span><small className="tb-status">{STATUS[S.P.status] || 'Borrador'}</small></button>
        </div>
        <div className="tb-devices" role="group" aria-label="Vista">
          {(['desktop', 'tablet', 'mobile'] as const).map((d) => <button key={d} className={`icon-btn${device === d ? ' active' : ''}`} title={{ desktop: 'Ordenador', tablet: 'Tableta', mobile: 'Móvil' }[d]} aria-label={{ desktop: 'Ordenador', tablet: 'Tableta', mobile: 'Móvil' }[d]} onClick={() => setDevice(d)}><Icon name={d} /></button>)}
        </div>
        <div className="tb-top-r">
          <button className="icon-btn" title="Ver la página en modo claro u oscuro" aria-label="Ver la página en modo claro u oscuro" onClick={() => headerAction('frame-theme')}><Icon name={frameTheme === 'light' ? 'moon' : 'sun'} /></button>
          <button className="icon-btn" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" disabled={undoOff} onClick={undo}><Icon name="undo" /></button>
          <button className="icon-btn" title="Rehacer (Ctrl+Y)" aria-label="Rehacer" disabled={S.hi >= S.hist.length - 1} onClick={redo}><Icon name="redo" /></button>
          <button className="icon-btn" title="Capas" aria-label="Capas" onClick={() => headerAction('layers-tab')}><Icon name="layers" /></button>
          <span className={`tb-save-state${dirty ? ' dirty' : ''}`}>{S.saving ? 'Guardando…' : dirty ? 'Cambios sin guardar' : S.P.id ? 'Todo guardado' : ''}</span>
          <button className="button" onClick={preview}><Icon name="eye" /><span>Vista previa</span></button>
          {!published && <button className="button-link" disabled={S.saving || (!dirty && !!S.P.id)} onClick={() => headerAction('save-draft')}>Guardar borrador</button>}
          <button className="button button-primary" disabled={S.saving || (published && !dirty)} onClick={() => headerAction('publish')}>{S.saving ? 'Guardando…' : published ? 'Actualizar' : can('publish') ? 'Publicar' : 'Enviar a revisión'}</button>
          <div className="dropdown"><button className="icon-btn" title="Más opciones" aria-label="Más opciones" aria-expanded={more} onClick={() => headerAction('more')}><Icon name="more" /></button>
            {more && <div className="dropdown-menu">
              <button onClick={() => headerAction('view-page')}><Icon name="external" />Ver la página publicada</button>
              <button onClick={() => headerAction('save-page-tpl')}><Icon name="star" />Guardar página como plantilla</button>
              <button onClick={() => headerAction('choose-template')}><Icon name="layers" />Cambiar a otra plantilla</button>
              <hr /><button onClick={() => headerAction('export')}><Icon name="download" />Exportar diseño (.json)</button>
              <button onClick={() => headerAction('import')}><Icon name="upload" />Importar diseño</button>
              <hr /><button onClick={() => headerAction('shortcuts')}><Icon name="more" />Atajos de teclado</button>
            </div>}
          </div>
        </div>
      </header>
      <div className="tb-body">
        <aside className="tb-panel" aria-label="Panel del constructor">{panel}</aside>
        <main className="tb-stage" data-device={device}><div className="tb-frame-wrap"><iframe ref={frame} className="tb-frame" title="Lienzo de la página" onLoad={onFrameLoad} /></div></main>
      </div>
      <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; importJson(f); }} />
      {modal === 'start' && <Modal title="¿Cómo quieres empezar?" wide onClose={() => setModal(null)}>
        <p className="muted">Elige un diseño de partida. Podrás cambiar todo después.</p>
        <div className="tb-start">{startOpts.map((o) => (
          <button key={o.id} className="tb-start-card" onClick={() => {
            setModal(null);
            if (o.id !== 'blank') applyPageTemplate(o.id);
            else if (S.layout.sections.length && confirm('¿Vaciar la página y empezar desde cero?')) { S.layout.sections = []; S.selId = null; commit(null); }
          }}>{o.thumb.length ? <Thumb sections={o.thumb} /> : <div className="th th-blank">＋</div>}<b>{o.name}</b><small>{o.desc}</small></button>
        ))}</div>
      </Modal>}
      {modal === 'shortcuts' && <Modal title="Atajos de teclado" onClose={() => setModal(null)}>
        <table className="shortcuts"><tbody>{SHORTCUTS.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
      </Modal>}
      {pick && <MediaPicker title="Elegir imagen" button="Usar esta imagen" onClose={() => setPick(null)} onSelect={(m) => {
        const sel = find(S.selId);
        setSetting(pick, m.url);
        if (pick === 'src' && sel?.kind === 'widget' && !sel.node.settings.alt) sel.node.settings.alt = m.alt || '';
        setPick(null);
      }} />}
    </div>
  );
}

function Thumb({ sections }: { sections: Section[] }) {
  return <div className="th">{sections.slice(0, 3).map((s, i) => (
    <div key={i} className="th-sec" style={{ background: s.settings.bg || '#1E1E1E' }}>{s.columns.map((c, j) => (
      <div key={j} className="th-col" style={{ flex: Number(c.settings.width) || 1 }}>{c.widgets.slice(0, 4).map((w, k) => <i key={k} className={`th-${w.type}`} />)}</div>
    ))}</div>
  ))}</div>;
}

// Texto editable de una línea (el mismo campo también se puede escribir directamente sobre la página)
function LineEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const r = useRef<HTMLDivElement>(null);
  useEffect(() => { if (r.current && document.activeElement !== r.current && r.current.innerHTML !== value) r.current.innerHTML = value || ''; }, [value]);
  return <div ref={r} className="tbf-rich line" contentEditable suppressContentEditableWarning onInput={() => { const h = r.current!.innerHTML; onChange(h === '<br>' ? '' : h); }} />;
}

const ALIGNS: [string, string, string][] = [['left', 'Izquierda', 'M21 6H3M15 12H3M17 18H3'], ['center', 'Centro', 'M21 6H3M17 12H7M19 18H5'], ['right', 'Derecha', 'M21 6H3M21 12H9M21 18H7']];

function FieldView({ f, n, set, onPick, onStruct }: { f: Field; n: Found; set: (k: string, v: unknown) => void; onPick: (k: string) => void; onStruct: (w: number[]) => void }) {
  const s = n.node.settings || {};
  const v = s[f.key];
  const val = v ?? '';
  const numVal = (e: React.ChangeEvent<HTMLInputElement>) => (e.target.value === '' ? '' : Number(e.target.value));
  const wrap = (inner: ReactNode, withLabel = true) => <div className={`tbf tbf-${f.type}`}>{withLabel && <span className="tbf-label">{f.label}</span>}{inner}{f.hint && <small className="tbf-hint">{f.hint}</small>}</div>;
  // El nombre accesible de cada control es la etiqueta del campo
  const a = { 'aria-label': f.label };
  switch (f.type) {
    case 'text': case 'url': return wrap(<input type="text" {...a} value={val} placeholder={f.placeholder || ''} onChange={(e) => set(f.key, e.target.value)} />);
    case 'number': return wrap(<input type="number" {...a} value={val} onChange={(e) => set(f.key, numVal(e))} />);
    case 'textarea': return wrap(<textarea {...a} rows={f.rows || 4} value={val} onChange={(e) => set(f.key, e.target.value)} />);
    case 'code': return wrap(<textarea {...a} className="tbf-code" rows={12} spellCheck={false} value={val} onChange={(e) => set(f.key, e.target.value)} />);
    case 'richline': return wrap(<><LineEditor value={String(val)} onChange={(h) => set(f.key, h)} /><small className="tbf-hint">También puedes escribir directamente sobre la página.</small></>);
    case 'rich': return wrap(<RichEditor value={String(val)} onChange={(h) => set(f.key, h)} />);
    case 'select': return wrap(<select {...a} value={String(val)} onChange={(e) => set(f.key, e.target.value)}>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>);
    case 'align': return wrap(<div className="tbf-seg" role="group" {...a}>{ALIGNS.map(([k, l, p]) => (
      <button key={k} type="button" title={l} aria-label={l} aria-pressed={(val || 'left') === k} className={(val || 'left') === k ? 'active' : ''} onClick={() => set(f.key, k)}><svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={p} /></svg></button>
    ))}</div>);
    case 'range': {
      const fallback = f.key === 'pt' || f.key === 'pb' ? 80 : f.key === 'gap' ? 32 : f.min;
      return wrap(<div className="tbf-range"><input type="range" {...a} min={f.min} max={f.max} value={val === '' ? fallback : val} onChange={(e) => set(f.key, numVal(e))} /><input type="number" {...a} min={f.min} max={f.max} value={val} placeholder={f.placeholder || 'auto'} onChange={(e) => set(f.key, numVal(e))} /></div>);
    }
    case 'color': return wrap(<>
      <div className="tbf-color"><input type="color" {...a} value={/^#[0-9a-f]{6}$/i.test(val) ? val : '#000000'} onChange={(e) => set(f.key, e.target.value)} /><input type="text" {...a} value={val} placeholder="Por defecto" onChange={(e) => set(f.key, e.target.value)} /><button type="button" className="icon-btn sm" title="Quitar color" aria-label="Quitar color" onClick={() => set(f.key, '')}><Icon name="close" /></button></div>
      <div className="tbf-swatches">{BRAND.map((c) => <button key={c} type="button" style={{ background: c }} className={String(val).toLowerCase() === c.toLowerCase() ? 'active' : ''} title={c} aria-label={`Color ${c}`} onClick={() => set(f.key, c)} />)}</div>
    </>);
    case 'image': return wrap(<>
      <div className="tbf-img">{val ? <img src={val} alt="" /> : <div className="tbf-img-empty">Sin imagen</div>}<div className="tbf-img-btns"><button type="button" className="button button-primary" onClick={() => onPick(f.key)}>{val ? 'Cambiar' : 'Elegir imagen'}</button>{val && <button type="button" className="button-link delete" onClick={() => set(f.key, '')}>Quitar</button>}</div></div>
      <input type="text" {...a} value={val} placeholder="o pega una URL" onChange={(e) => set(f.key, e.target.value)} />
    </>);
    case 'toggle': return wrap(<label className="tbf-toggle"><input type="checkbox" checked={!!v} onChange={(e) => set(f.key, e.target.checked)} /><span></span>{f.label}</label>, false);
    case 'icon': return wrap(<div className="tbf-icon"><input type="text" {...a} value={val} maxLength={4} onChange={(e) => set(f.key, e.target.value)} /><div className="tbf-icons">{EMOJIS.map((ic) => <button key={ic} type="button" aria-label={`Usar ${ic}`} onClick={() => set(f.key, ic)}>{ic}</button>)}</div></div>);
    case 'struct': {
      const cur = (n.node as Section).columns.map((c) => Number(c.settings.width) || 0).join(',');
      return wrap(<div className="tbf-structs">{STRUCTS.map((st) => (
        <button key={st.join(',')} type="button" className={st.join(',') === cur ? 'active' : ''} title={`${st.length} columna${st.length > 1 ? 's' : ''}`} aria-label={`${st.length} columna${st.length > 1 ? 's' : ''}`} onClick={() => onStruct(st)}>{st.map((w, i) => <i key={i} style={{ flex: w }} />)}</button>
      ))}</div>);
    }
    default: return null;
  }
}
