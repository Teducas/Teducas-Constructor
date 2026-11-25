'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ErrorNotice, fmtDate, Icon, Loading, Modal, qs, useDocumentTitle, useToast } from './lib';

export type MediaItem = { id: number; url: string; mime: string; title: string; alt: string; original_name: string; size: number; created: string; uploader?: string; width?: number; height?: number };

export const fmtSize = (b: number) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

export function uploadFile(file: File, onProgress?: (p: number) => void): Promise<MediaItem> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/media');
    x.setRequestHeader('X-Prensa', '1');
    x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    x.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    x.upload.onprogress = (e) => onProgress && e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => { let d: { error?: string } = {}; try { d = JSON.parse(x.responseText); } catch { /* */ } if (x.status < 300) resolve(d as MediaItem); else reject(new Error(d.error || 'Error al subir el archivo')); };
    x.onerror = () => reject(new Error('Error de red al subir el archivo'));
    x.send(file);
  });
}

export function Thumb({ m }: { m: MediaItem }) {
  return m.mime.startsWith('image/') ? <img src={m.url} alt="" loading="lazy" /> : <div className="file-icon"><Icon name="file" /><span>{m.original_name}</span></div>;
}

export function Dropzone({ onFiles, accept = '' }: { onFiles: (f: File[]) => void; accept?: string }) {
  const [over, setOver] = useState(false);
  return (
    <div className={`dropzone${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); onFiles([...e.dataTransfer.files]); }}>
      <p className="dz-title">Arrastra archivos aquí para subirlos</p><p>o</p>
      <label className="button">Seleccionar archivos<input type="file" multiple accept={accept || undefined} hidden onChange={(e) => { onFiles([...(e.target.files || [])]); e.target.value = ''; }} /></label>
      <p className="hint">Tamaño máximo de archivo: 25 MB. Formatos: JPG, PNG, GIF, WebP, AVIF, PDF, MP4, WebM, MP3, TXT.</p>
    </div>
  );
}

type Up = { key: number; name: string; pct: number; state: '' | 'ok' | 'err'; msg?: string };
// Sube varios archivos mostrando una barra de progreso por archivo
export function useUploads() {
  const [list, setList] = useState<Up[]>([]);
  const seq = useRef(0);
  const upload = useCallback(async (files: File[]) => {
    const done: MediaItem[] = [];
    for (const f of files) {
      const key = ++seq.current;
      const patch = (p: Partial<Up>) => setList((l) => l.map((u) => (u.key === key ? { ...u, ...p } : u)));
      setList((l) => [{ key, name: f.name, pct: 0, state: '' }, ...l]);
      try { done.push(await uploadFile(f, (p) => patch({ pct: Math.round(p * 100) }))); patch({ pct: 100, state: 'ok' }); }
      catch (e) { patch({ state: 'err', msg: (e as Error).message }); }
    }
    return done;
  }, []);
  const view = (
    <div className="upload-list">{list.map((u) => (
      <div key={u.key} className={`upload-item ${u.state}`}><span className="name">{u.name}</span><span className="bar"><i style={{ width: u.pct + '%' }} /></span>{u.msg && <span className="err-msg">{u.msg}</span>}</div>
    ))}</div>
  );
  return { upload, view };
}

function CopyUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const full = (typeof location !== 'undefined' ? location.origin : '') + url;
  return <div className="copy-row"><input readOnly value={full} aria-label="URL del archivo" /><button type="button" className="button" onClick={() => { navigator.clipboard?.writeText(full); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? '¡Copiado!' : 'Copiar'}</button></div>;
}

// Título, texto alternativo y URL de un archivo; guarda al salir de cada campo
export function MediaFields({ m, onSaved }: { m: MediaItem; onSaved: (m: MediaItem) => void }) {
  const { toast, error } = useToast();
  const [f, setF] = useState({ title: m.title || '', alt: m.alt || '' });
  useEffect(() => setF({ title: m.title || '', alt: m.alt || '' }), [m.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (k: 'title' | 'alt') => {
    if (f[k] === (m[k] || '')) return;
    try { const r = await api<MediaItem>('PUT', '/api/media/' + m.id, { [k]: f[k] }); onSaved({ ...m, ...r }); toast('Guardado.', 'success', 1800); } catch (e) { error(e); }
  };
  return (
    <>
      <div className="att-info"><b>{m.original_name}</b><span>{fmtDate(m.created)}</span><span>{fmtSize(m.size)} · {m.mime}</span>{m.uploader && <span>Subido por: {m.uploader}</span>}</div>
      <label>Título<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onBlur={() => save('title')} /></label>
      {m.mime.startsWith('image/') && <label>Texto alternativo<textarea rows={2} value={f.alt} onChange={(e) => setF({ ...f, alt: e.target.value })} onBlur={() => save('alt')} /><small>Describe el propósito de la imagen. Déjalo vacío si es puramente decorativa.</small></label>}
      <label>URL del archivo<CopyUrl url={m.url} /></label>
    </>
  );
}

export function MediaLibrary({ q }: { q: Record<string, string | undefined> }) {
  useDocumentTitle('Biblioteca');
  const router = useRouter();
  const { toast, error } = useToast();
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showUp, setShowUp] = useState(!!q.upload);
  const [search, setSearch] = useState(q.search || '');
  const [open, setOpen] = useState(-1);
  const { upload, view } = useUploads();

  useEffect(() => { api<MediaItem[]>('GET', '/api/media?' + new URLSearchParams({ search: q.search || '', type: q.type || '' })).then(setItems, (e) => setErr(e.message)); }, [q.search, q.type]);
  const onFiles = async (files: File[]) => {
    setShowUp(true);
    const done = await upload(files);
    if (done.length) { setItems((l) => [...done, ...(l || [])]); toast(`${done.length} ${done.length === 1 ? 'archivo subido' : 'archivos subidos'}.`); }
  };
  const go = (changes: Record<string, string>) => router.push(qs('/admin/media', { ...q, upload: '', ...changes }));
  useEffect(() => {
    if (open < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input,textarea')) return;
      if (e.key === 'ArrowLeft') setOpen((i) => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setOpen((i) => Math.min((items?.length || 1) - 1, i + 1));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, items?.length]);

  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!items) return <div className="wrap"><Loading /></div>;
  const m = open >= 0 ? items[open] : null;
  const del = async () => {
    if (!m || !confirm('Vas a borrar este archivo de tu sitio de forma permanente. Esta acción no se puede deshacer. ¿Continuar?')) return;
    try { await api('DELETE', '/api/media/' + m.id); setItems(items.filter((x) => x.id !== m.id)); setOpen(-1); toast('Archivo borrado.'); } catch (e) { error(e); }
  };
  let preview: ReactNode = null;
  if (m) preview = m.mime.startsWith('image/') ? <img src={m.url} alt="" /> : m.mime.startsWith('video/') ? <video src={m.url} controls /> : m.mime.startsWith('audio/') ? <audio src={m.url} controls /> : <div className="file-icon big"><Icon name="file" /></div>;

  return (
    <div className="wrap"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setShowUp(true); } }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); onFiles([...e.dataTransfer.files]); } }}>
      <div className="page-head"><h1>Biblioteca</h1><button className="page-title-action" onClick={() => setShowUp(!showUp)}>Añadir nuevo</button></div>
      <div className="uploader" hidden={!showUp}><Dropzone onFiles={onFiles} />{view}</div>
      <div className="media-toolbar">
        <select aria-label="Filtrar por tipo" value={q.type || ''} onChange={(e) => go({ type: e.target.value })}>
          <option value="">Todos los archivos</option><option value="image">Imágenes</option><option value="video">Vídeo</option><option value="audio">Audio</option><option value="application">Documentos</option>
        </select>
        <form className="search-box" onSubmit={(e) => { e.preventDefault(); go({ search: search.trim() }); }}><input type="search" placeholder="Buscar archivos" aria-label="Buscar archivos" value={search} onChange={(e) => setSearch(e.target.value)} /></form>
      </div>
      <div className="media-grid">
        {items.length ? items.map((x, i) => <button key={x.id} className="attachment" title={x.title} onClick={() => setOpen(i)}><Thumb m={x} /></button>)
          : <p className="no-media">No hay archivos. Arrastra archivos a esta pantalla para subirlos.</p>}
      </div>
      {m && (
        <Modal title="Detalles del adjunto" wide onClose={() => setOpen(-1)}
          tools={<><button className="icon-btn" disabled={open <= 0} aria-label="Anterior" onClick={() => setOpen(open - 1)}><Icon name="left" /></button><button className="icon-btn" disabled={open >= items.length - 1} aria-label="Siguiente" onClick={() => setOpen(open + 1)}><Icon name="right" /></button></>}>
          <div className="att-details">
            <div className="att-preview">{preview}</div>
            <div className="att-side form-stack">
              <MediaFields m={m} onSaved={(r) => setItems(items.map((x) => (x.id === r.id ? r : x)))} />
              <p className="att-links"><a href={m.url} target="_blank" rel="noopener">Ver archivo</a> | <a href="#" className="delete" onClick={(e) => { e.preventDefault(); del(); }}>Borrar permanentemente</a></p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// Selector de medios para imagen destacada, bloques de imagen, constructor y cursos
export function MediaPicker({ title = 'Seleccionar o subir medio', button = 'Seleccionar', type = 'image', onSelect, onClose }: { title?: string; button?: string; type?: string; onSelect: (m: MediaItem) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'library' | 'upload'>('library');
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [sel, setSel] = useState<MediaItem | null>(null);
  const [search, setSearch] = useState('');
  const { upload, view } = useUploads();
  useEffect(() => {
    const t = setTimeout(() => api<MediaItem[]>('GET', `/api/media?type=${type}&search=${encodeURIComponent(search)}`).then(setItems, () => setItems([])), search ? 300 : 0);
    return () => clearTimeout(t);
  }, [search, type]);
  const choose = (m = sel) => { if (m) { onSelect(m); onClose(); } };
  return (
    <Modal title={title} wide onClose={onClose} footer={<><span className="mm-sel muted">{sel ? '1 elemento seleccionado' : ''}</span><button className="button button-primary" disabled={!sel} onClick={() => choose()}>{button}</button></>}>
      <div className="mm">
        <div className="mm-tabs" role="tablist">
          <button role="tab" className={tab === 'upload' ? 'active' : undefined} onClick={() => setTab('upload')}>Subir archivos</button>
          <button role="tab" className={tab === 'library' ? 'active' : undefined} onClick={() => setTab('library')}>Biblioteca</button>
        </div>
        <div className="mm-body">
          <div className="mm-main">
            {tab === 'upload' ? <><Dropzone accept={type === 'image' ? 'image/*' : ''} onFiles={async (files) => { const done = await upload(files); if (done.length) { setItems((l) => [...done, ...(l || [])]); setSel(done[0]); setTab('library'); } }} />{view}</>
              : !items ? <Loading />
                : <><div className="mm-search"><input type="search" placeholder="Buscar archivos" aria-label="Buscar archivos" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                  <div className="media-grid small">{items.length ? items.map((m) => (
                    <button key={m.id} className={`attachment${sel?.id === m.id ? ' selected' : ''}`} onClick={() => setSel(m)} onDoubleClick={() => choose(m)}><Thumb m={m} />{sel?.id === m.id && <span className="check"><Icon name="check" /></span>}</button>
                  )) : <p className="no-media">No hay archivos todavía. Usa la pestaña «Subir archivos».</p>}</div></>}
          </div>
          <aside className="mm-side">
            {sel ? <><h3>Detalles del adjunto</h3><div className="mm-thumb"><Thumb m={sel} /></div><div className="form-stack"><MediaFields m={sel} onSaved={(r) => { setSel(r); setItems((l) => (l || []).map((x) => (x.id === r.id ? r : x))); }} /></div></>
              : <p className="muted">Selecciona un archivo para ver sus detalles.</p>}
          </aside>
        </div>
      </div>
    </Modal>
  );
}
