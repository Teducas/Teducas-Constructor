'use client';
// Utilidades del panel en React: API, avisos, permisos, iconos y formato.
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ICONS, type IconName } from './icons';

export type Me = {
  id: number; login: string; email: string; display_name: string; role: string; caps: string[]; pending: number;
  site: { name: string; default_comment_status: string };
};

// ---------- API ----------
export class ApiError extends Error {}
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: { 'X-Prensa': '1' } };
  if (body !== undefined) { (init.headers as Record<string, string>)['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
  const r = await fetch(path, init);
  if (r.status === 401) { location.href = '/login?redirect_to=' + encodeURIComponent(location.pathname + location.search); throw new ApiError('auth'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((data as { error?: string }).error || 'Error ' + r.status);
  return data as T;
}
// Carga datos y los recarga cuando cambia la ruta pedida
export function useApi<T>(path: string | null) {
  const [state, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: !!path });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    set((s) => ({ ...s, loading: true, error: null }));
    api<T>('GET', path).then((data) => alive && set({ data, error: null, loading: false }), (e: Error) => alive && e.message !== 'auth' && set({ data: null, error: e.message, loading: false }));
    return () => { alive = false; };
  }, [path, tick]);
  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) };
}

// ---------- Usuario actual y permisos ----------
const MeCtx = createContext<{ me: Me; setMe: (m: Me) => void } | null>(null);
export function MeProvider({ me: initial, children }: { me: Me; children: ReactNode }) {
  const [me, setMe] = useState(initial);
  return <MeCtx.Provider value={{ me, setMe }}>{children}</MeCtx.Provider>;
}
export function useMe() {
  const v = useContext(MeCtx);
  if (!v) throw new Error('useMe fuera de MeProvider');
  return { ...v, can: (cap: string) => v.me.caps.includes(cap) };
}

// ---------- Avisos ----------
type Toast = { id: number; html: ReactNode; type: 'success' | 'error' | 'info'; out?: boolean };
const ToastCtx = createContext<(html: ReactNode, type?: Toast['type'], ms?: number) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = useCallback((html: ReactNode, type: Toast['type'] = 'success', ms = 4500) => {
    const id = ++seq.current;
    setList((l) => [...l, { id, html, type }]);
    setTimeout(() => setList((l) => l.map((t) => (t.id === id ? { ...t, out: true } : t))), ms);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), ms + 300);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div id="toasts" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.type}${t.out ? ' out' : ''}`}>
            <span>{t.html}</span><button aria-label="Cerrar" onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}>×</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export function useToast() {
  const push = useContext(ToastCtx);
  return { toast: push, error: (e: unknown) => { const m = (e as Error)?.message || String(e); if (m !== 'auth') push(m, 'error', 7000); } };
}

// ---------- Iconos y formato ----------
export function Icon({ name, className = '' }: { name: IconName | string; className?: string }) {
  const paths = (ICONS as Record<string, string>)[name] || '';
  return <svg className={`ico ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: paths }} />;
}
export const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtMonth = (ym: string) => new Date(ym + '-15').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
export const initial = (s?: string | null) => String(s || '?').trim().charAt(0).toUpperCase();
export const qs = (base: string, q: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)]));
  const s = p.toString();
  return base + (s ? '?' + s : '');
};
// Pantallas aún no migradas: se abren en el panel anterior
export const legacy = (hash: string) => `/admin/clasico#${hash}`;

// ---------- Piezas comunes ----------
export function Loading() { return <div className="loading"><span className="spinner" /></div>; }
export function ErrorNotice({ message }: { message: string }) { return <div className="notice notice-error"><p>{message}</p></div>; }
export function Pager({ page, pages, total, href }: { page: number; pages: number; total: number; href: (n: number) => string }) {
  const P = (n: number, label: string, dis: boolean) => (dis ? <span className="pg disabled">{label}</span> : <Link className="pg" href={href(n)}>{label}</Link>);
  return (
    <div className="tablenav-pages"><span className="displaying-num">{total} {total === 1 ? 'elemento' : 'elementos'}</span>
      {pages > 1 && <>{P(1, '«', page <= 1)}{P(page - 1, '‹', page <= 1)}<span className="paging-text">{page} de {pages}</span>{P(page + 1, '›', page >= pages)}{P(pages, '»', page >= pages)}</>}
    </div>
  );
}
export function Modal({ title, onClose, children, footer, tools, wide = false }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; tools?: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); } };
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => (box.current?.querySelector<HTMLElement>('.modal-body input, .modal-body select, .modal-body button, [data-close]'))?.focus(), 0);
    return () => { document.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><div className="modal-tools">{tools}<button className="icon-btn" data-close aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button></div></header>
        <div className="modal-body">{children}</div>{footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}
// Casillas de selección de una tabla
export function useChecks() {
  const [checked, setChecked] = useState<number[]>([]);
  return {
    checked, clear: () => setChecked([]),
    all: (ids: number[]) => ({ checked: ids.length > 0 && ids.every((id) => checked.includes(id)), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setChecked(e.target.checked ? ids : []) }),
    one: (id: number) => ({ checked: checked.includes(id), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setChecked((c) => (e.target.checked ? [...c, id] : c.filter((x) => x !== id))) }),
  };
}
// Avisa antes de salir de una pantalla con cambios sin guardar (enlaces del panel y cierre de pestaña)
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const msg = 'Hay cambios sin guardar. ¿Seguro que quieres salir de esta pantalla?';
    const onBefore = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || e.defaultPrevented || a.getAttribute('href')?.startsWith('#')) return;
      if (!confirm(msg)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('beforeunload', onBefore);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', onBefore); document.removeEventListener('click', onClick, true); };
  }, [dirty]);
}
export function useDocumentTitle(title: string) {
  const { me } = useMe();
  useEffect(() => { document.title = `${title} · ${me.site.name}`; }, [title, me.site.name]);
}
