'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, ErrorNotice, Icon, Loading, useDocumentTitle, useMe, useToast, useUnsavedGuard } from './lib';

const KEYS = ['blogname', 'blogdescription', 'show_logo', 'color_scheme', 'accent_color', 'header_layout', 'show_sidebar', 'footer_text', 'show_on_front', 'page_on_front', 'posts_per_page'] as const;
type Key = (typeof KEYS)[number];
type Draft = Record<Key, string | number | boolean>;
const SWATCHES = ['#FCB606', '#FA6701', '#0066FF', '#501083', '#FCF0D4', '#FFFFFF'];

export function Customize() {
  useDocumentTitle('Personalizar');
  const { me, setMe } = useMe();
  const { toast, error } = useToast();
  const [saved, setSaved] = useState<Draft | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pages, setPages] = useState<{ id: number; title: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [device, setDevice] = useState('desktop');
  const frame = useRef<HTMLIFrameElement>(null);
  const changed = !!draft && !!saved && KEYS.some((k) => String(draft[k]) !== String(saved[k]));
  useUnsavedGuard(changed);

  useEffect(() => {
    document.body.classList.add('customizing');
    return () => document.body.classList.remove('customizing');
  }, []);
  useEffect(() => {
    Promise.all([api<Draft>('GET', '/api/options'), api<{ items: { id: number; title: string }[] }>('GET', '/api/posts?type=page&status=publish&per_page=100')]).then(([o, p]) => {
      const d = Object.fromEntries(KEYS.map((k) => [k, o[k]])) as Draft;
      setSaved(d); setDraft(d); setPages(p.items);
    }, (e) => setErr(e.message));
  }, []);
  // Recarga la vista previa con los cambios sin publicar (?_cp=…), manteniendo la página que se esté viendo
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => {
      const f = frame.current; if (!f) return;
      let path = '/';
      try { path = f.contentWindow?.location.pathname || '/'; } catch { /* */ }
      f.src = path + '?_cp=' + encodeURIComponent(JSON.stringify(draft));
    }, 350);
    return () => clearTimeout(t);
  }, [draft]);

  if (err) return <div className="customizer"><ErrorNotice message={err} /></div>;
  if (!draft || !saved) return <div className="wrap"><Loading /></div>;
  const set = (k: Key, v: string | number | boolean) => setDraft({ ...draft, [k]: v });
  const onFrameLoad = () => {
    try { const l = frame.current?.contentWindow?.location; if (changed && l && !l.search.includes('_cp=')) setDraft({ ...draft }); } catch { /* */ }
  };
  const publish = async () => {
    try {
      const r = await api<Draft>('PUT', '/api/options', draft);
      const d = Object.fromEntries(KEYS.map((k) => [k, r[k]])) as Draft;
      setSaved(d); setDraft(d); setMe({ ...me, site: { ...me.site, name: String(r.blogname) } });
      toast('Cambios publicados.');
    } catch (e) { error(e); }
  };
  const radio = (k: Key, name: string, opts: [string, string][], fallback: string) => opts.map(([v, l]) => (
    <label key={v} className="radio"><input type="radio" name={name} checked={String(draft[k] || fallback) === v} onChange={() => set(k, v)} /> {l}</label>
  ));

  return (
    <div className="customizer">
      <aside className="cz-panel">
        <header className="cz-head"><Link href="/admin" className="icon-btn" aria-label="Cerrar el personalizador"><Icon name="close" /></Link><button className="button button-primary" disabled={!changed} onClick={publish}>{changed ? 'Publicar' : 'Publicado'}</button></header>
        <div className="cz-info"><small>Estás personalizando</small><b>{String(saved.blogname)}</b></div>
        <div className="cz-sections">
          <details open><summary>Identidad del sitio</summary><div className="form-stack">
            <label>Título del sitio<input value={String(draft.blogname ?? '')} onChange={(e) => set('blogname', e.target.value)} /></label>
            <label>Descripción corta<input value={String(draft.blogdescription ?? '')} onChange={(e) => set('blogdescription', e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={draft.show_logo !== false} onChange={(e) => set('show_logo', e.target.checked)} /> Mostrar el logotipo de Teducas en la cabecera</label>
          </div></details>
          <details open><summary>Modo claro y oscuro</summary><div className="form-stack">
            <fieldset><legend>Modo por defecto del sitio</legend>{radio('color_scheme', 'cs', [['auto', 'Automático (según el dispositivo del visitante)'], ['dark', 'Oscuro'], ['light', 'Claro']], 'auto')}</fieldset>
            <small>Los visitantes pueden cambiarlo con el botón ☀/☾ de la cabecera; su elección se recuerda en su navegador.</small>
          </div></details>
          <details><summary>Colores</summary><div className="form-stack">
            <label>Color de acento<div className="color-row"><input type="color" value={String(draft.accent_color)} onChange={(e) => set('accent_color', e.target.value)} /><code>{String(draft.accent_color)}</code></div></label>
            <div className="swatches">{SWATCHES.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Usar ${c}`} onClick={() => set('accent_color', c)} />)}</div>
          </div></details>
          <details><summary>Diseño</summary><div className="form-stack">
            <fieldset><legend>Cabecera</legend>{radio('header_layout', 'hl', [['left', 'Logo a la izquierda, menú a la derecha'], ['center', 'Logo y menú centrados']], 'left')}</fieldset>
            <label className="check"><input type="checkbox" checked={!!draft.show_sidebar} onChange={(e) => set('show_sidebar', e.target.checked)} /> Mostrar barra lateral con widgets</label>
          </div></details>
          <details><summary>Ajustes de la página de inicio</summary><div className="form-stack">
            {radio('show_on_front', 'sof', [['posts', 'Tus últimas publicaciones'], ['page', 'Una página estática']], 'posts')}
            <label>Portada<select value={Number(draft.page_on_front) || 0} onChange={(e) => set('page_on_front', Number(e.target.value))}><option value={0}>— Elegir —</option>{pages.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
            <label>Publicaciones por página<input type="number" min={1} max={50} value={Number(draft.posts_per_page)} onChange={(e) => set('posts_per_page', Number(e.target.value))} /></label>
          </div></details>
          <details><summary>Pie de página</summary><div className="form-stack"><label>Texto del pie<input value={String(draft.footer_text ?? '')} placeholder={`© ${new Date().getFullYear()} ${saved.blogname}`} onChange={(e) => set('footer_text', e.target.value)} /></label></div></details>
          <details><summary>Menús</summary><div className="form-stack"><p>Gestiona el menú principal desde la pantalla de menús.</p><Link className="button" href="/admin/menus">Ir a Menús</Link></div></details>
        </div>
        <footer className="cz-devices">{(['desktop', 'tablet', 'mobile'] as const).map((d) => (
          <button key={d} className={`icon-btn${device === d ? ' active' : ''}`} aria-label={{ desktop: 'Ordenador', tablet: 'Tableta', mobile: 'Móvil' }[d]} onClick={() => setDevice(d)}><Icon name={d} /></button>
        ))}</footer>
      </aside>
      <div className="cz-preview" data-device={device}><iframe ref={frame} title="Vista previa del sitio" src="/" onLoad={onFrameLoad} /></div>
    </div>
  );
}
