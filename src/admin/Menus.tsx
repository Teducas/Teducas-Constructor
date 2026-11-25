'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ErrorNotice, Icon, Loading, useDocumentTitle, useToast, useUnsavedGuard } from './lib';

type Item = { type: 'page' | 'post' | 'category' | 'custom'; object_id?: number; label: string; url?: string; depth: number };
type Src = { id: number; title: string; parent_id?: number };
const TYPE: Record<Item['type'], string> = { page: 'Página', post: 'Publicación', category: 'Categoría', custom: 'Enlace personalizado' };

export function Menus() {
  useDocumentTitle('Menús');
  const { toast, error } = useToast();
  const [data, setData] = useState<{ pages: Src[]; posts: Src[]; cats: Src[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState(-1);
  const [checked, setChecked] = useState<Record<string, number[]>>({});
  const [custom, setCustom] = useState({ url: '', label: '' });
  const [loadTick, setLoadTick] = useState(0);
  const drag = useRef(-1);
  const ul = useRef<HTMLUListElement>(null);
  useUnsavedGuard(dirty);

  useEffect(() => {
    Promise.all([
      api<{ auto: boolean; items: Item[] }>('GET', '/api/menu'), api<{ items: Src[] }>('GET', '/api/posts?type=page&status=publish&per_page=100'),
      api<{ items: Src[] }>('GET', '/api/posts?type=post&status=publish&per_page=30'), api<{ id: number; name: string }[]>('GET', '/api/terms?taxonomy=category'),
    ]).then(([menu, pages, posts, cats]) => {
      setData({ pages: pages.items, posts: posts.items, cats: cats.map((c) => ({ id: c.id, title: c.name })) });
      setAuto(menu.auto);
      setItems(menu.auto ? [{ type: 'custom', label: 'Inicio', url: '/', depth: 0 }, ...pages.items.filter((p) => !p.parent_id).map((p) => ({ type: 'page' as const, object_id: p.id, label: '', depth: 0 }))] : menu.items);
      setDirty(false); setOpen(-1);
    }, (e) => setErr(e.message));
  }, [loadTick]);

  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!data) return <div className="wrap"><Loading /></div>;
  const names: Record<string, Record<number, string>> = {
    page: Object.fromEntries(data.pages.map((p) => [p.id, p.title])), post: Object.fromEntries(data.posts.map((p) => [p.id, p.title])), category: Object.fromEntries(data.cats.map((c) => [c.id, c.title])),
  };
  const original = (it: Item) => (it.type === 'custom' ? '' : names[it.type]?.[it.object_id!] ?? '(elemento borrado)');
  const change = (next: Item[]) => { setItems(next); setDirty(true); setAuto(false); };
  const patch = (i: number, p: Partial<Item>) => change(items.map((it, j) => (j === i ? { ...it, ...p } : it)));
  const move = (i: number, d: number) => { const n = [...items]; const j = i + d; [n[i], n[j]] = [n[j], n[i]]; if (j === 0) n[0] = { ...n[0], depth: 0 }; change(n); setOpen(j); };
  const addFrom = (t: 'page' | 'post' | 'category') => {
    const ids = checked[t] || [];
    if (!ids.length) return;
    change([...items, ...ids.map((id) => ({ type: t, object_id: id, label: '', depth: 0 }))]);
    setChecked({ ...checked, [t]: [] });
  };
  const addCustom = () => {
    if (!custom.url.trim() || !custom.label.trim()) return toast('Escribe la URL y el texto del enlace.', 'error');
    change([...items, { type: 'custom', url: custom.url.trim(), label: custom.label.trim(), depth: 0 }]); setCustom({ url: '', label: '' });
  };
  const save = async () => {
    try { await api('PUT', '/api/menu', auto ? { auto: true } : { items }); setDirty(false); toast(<>Menú guardado. <a href="/" target="_blank" rel="noopener">Ver sitio</a></>); } catch (e) { error(e); }
  };
  const reset = async () => {
    if (!confirm('¿Volver al menú automático? Se perderá el menú personalizado.')) return;
    try { await api('PUT', '/api/menu', { auto: true }); toast('Menú automático restaurado.'); setLoadTick((t) => t + 1); } catch (e) { error(e); }
  };
  // Arrastrar y soltar; arrastrar hacia la derecha lo convierte en subelemento
  const onDragOver = (e: React.DragEvent, j: number) => {
    e.preventDefault();
    const from = drag.current;
    if (from < 0 || j === from) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
    const n = [...items]; const [it] = n.splice(from, 1);
    let to = j > from ? (after ? j : j - 1) : (after ? j + 1 : j);
    to = Math.max(0, Math.min(n.length, to));
    const left = ul.current?.getBoundingClientRect().left || 0;
    n.splice(to, 0, { ...it, depth: to > 0 && e.clientX - left > 60 ? 1 : 0 });
    drag.current = to; setOpen(-1); change(n);
  };
  const sources: ['page' | 'post' | 'category', string, Src[]][] = [['page', 'Páginas', data.pages], ['post', 'Publicaciones', data.posts], ['category', 'Categorías', data.cats]];

  return (
    <div className="wrap">
      <div className="page-head"><h1>Menús</h1></div>
      <p className="description">El menú principal aparece en la cabecera de tu sitio. Añade páginas, publicaciones, categorías o enlaces y ordénalos arrastrándolos.</p>
      <div className="menus-wrap">
        <div className="menu-sources">
          <h2>Añadir elementos del menú</h2>
          {sources.map(([t, label, list], i) => (
            <details key={t} className="accordion" open={i === 0}><summary>{label}</summary><div className="acc-body">
              <div className="checklist">{list.length ? list.map((s) => (
                <label key={s.id}><input type="checkbox" checked={(checked[t] || []).includes(s.id)} onChange={(e) => setChecked({ ...checked, [t]: e.target.checked ? [...(checked[t] || []), s.id] : (checked[t] || []).filter((x) => x !== s.id) })} /> {s.title || '(sin título)'}</label>
              )) : <p className="muted">No hay elementos.</p>}</div>
              <div className="acc-actions"><button className="button-link" onClick={() => setChecked({ ...checked, [t]: list.map((s) => s.id) })}>Seleccionar todo</button><button className="button" onClick={() => addFrom(t)}>Añadir al menú</button></div>
            </div></details>
          ))}
          <details className="accordion"><summary>Enlaces personalizados</summary><div className="acc-body form-stack">
            <label>URL<input placeholder="https://" value={custom.url} onChange={(e) => setCustom({ ...custom, url: e.target.value })} /></label>
            <label>Texto del enlace<input value={custom.label} onChange={(e) => setCustom({ ...custom, label: e.target.value })} /></label>
            <div className="acc-actions"><span /><button className="button" onClick={addCustom}>Añadir al menú</button></div>
          </div></details>
        </div>
        <div className="menu-edit">
          <div className="menu-edit-head"><b>Menú principal</b><button className="button button-primary" onClick={save}>Guardar menú</button></div>
          <div className="menu-edit-body">
            {auto && <div className="notice notice-info auto-note"><p>Ahora mismo el menú se genera <b>automáticamente</b> con tus páginas publicadas. Cualquier cambio que hagas aquí creará un menú personalizado.</p></div>}
            <ul className="menu-items" ref={ul}>
              {items.map((it, i) => (
                <li key={i} className={`menu-item depth-${it.depth ? 1 : 0}${open === i ? ' open' : ''}`} draggable
                  onDragStart={(e) => { drag.current = i; e.dataTransfer.effectAllowed = 'move'; (e.currentTarget as HTMLElement).classList.add('dragging'); }}
                  onDragEnd={(e) => { drag.current = -1; (e.currentTarget as HTMLElement).classList.remove('dragging'); }}
                  onDragOver={(e) => onDragOver(e, i)}>
                  <div className="mi-bar"><span className="mi-handle"><Icon name="drag" /></span><span className="mi-title">{it.label || original(it) || '(sin etiqueta)'}</span>{it.depth > 0 && <span className="mi-sub">subelemento</span>}<span className="mi-type">{TYPE[it.type]}</span>
                    <button className="icon-btn" aria-label="Editar elemento" onClick={() => setOpen(open === i ? -1 : i)}><Icon name={open === i ? 'up' : 'down'} /></button></div>
                  {open === i && (
                    <div className="mi-body form-stack">
                      {it.type === 'custom' && <label>URL<input value={it.url || ''} onChange={(e) => patch(i, { url: e.target.value })} /></label>}
                      <label>Etiqueta de navegación<input value={it.label} placeholder={original(it)} onChange={(e) => patch(i, { label: e.target.value })} /></label>
                      {it.type !== 'custom' && <p className="muted">Original: <b>{original(it)}</b></p>}
                      <div className="mi-move">Mover: <button className="button-link" disabled={i === 0} onClick={() => move(i, -1)}>Subir</button><button className="button-link" disabled={i === items.length - 1} onClick={() => move(i, 1)}>Bajar</button>
                        {it.depth ? <button className="button-link" onClick={() => patch(i, { depth: 0 })}>Sacar del submenú</button> : i > 0 && <button className="button-link" onClick={() => patch(i, { depth: 1 })}>Convertir en subelemento</button>}</div>
                      <p><button className="button-link delete" onClick={() => { change(items.filter((_, j) => j !== i)); setOpen(-1); }}>Eliminar</button> | <button className="button-link" onClick={() => setOpen(-1)}>Cancelar</button></p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {items.length === 0 && <p className="muted empty-menu">Añade elementos desde la columna de la izquierda.</p>}
          </div>
          <div className="menu-edit-foot">{!auto ? <button className="button-link delete" onClick={reset}>Volver al menú automático</button> : <span />}<button className="button button-primary" onClick={save}>Guardar menú</button></div>
        </div>
      </div>
    </div>
  );
}
