'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ErrorNotice, fmtDateTime, initial, legacy, Loading, qs, useApi, useChecks, useDocumentTitle, useToast } from './lib';
import { refreshPending } from './Shell';

type C = {
  id: number; post_id: number; parent_id: number; status: string; author_name: string; author_email: string; author_url: string; content: string; created: string;
  post_title: string; post_slug: string; post_type: string; parent_author?: string;
};
type Data = { items: C[]; counts: Record<string, number> };
const TABS: [string, string][] = [['all', 'Todos'], ['pending', 'Pendientes'], ['approved', 'Aprobados'], ['spam', 'Spam'], ['trash', 'Papelera']];

export function Comments({ q }: { q: Record<string, string | undefined> }) {
  useDocumentTitle('Comentarios');
  const router = useRouter();
  const { toast, error } = useToast();
  const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]).toString();
  const { data, error: err, reload } = useApi<Data>('/api/comments?' + params);
  const [search, setSearch] = useState(q.search || '');
  const [bulkAction, setBulkAction] = useState('');
  const [box, setBox] = useState<{ id: number; edit: boolean; author_name: string; author_email: string; author_url: string; content: string } | null>(null);
  const checks = useChecks();

  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!data) return <div className="wrap"><Loading /></div>;
  const status = q.status || 'all';
  const binned = status === 'trash' || status === 'spam';

  const setStatus = async (ids: number[], action: string) => {
    if (!ids.length || !action) return;
    if (action === 'delete' && !confirm('¿Borrar permanentemente? Esta acción no se puede deshacer.')) return;
    try { await api('POST', '/api/comments/bulk', { ids, action }); checks.clear(); refreshPending(); reload(); } catch (e) { error(e); }
  };
  const send = async (c: C) => {
    if (!box || !box.content.trim()) return;
    try {
      if (box.edit) await api('PUT', '/api/comments/' + c.id, { author_name: box.author_name, author_email: box.author_email, author_url: box.author_url, content: box.content });
      else await api('POST', '/api/comments', { post_id: c.post_id, parent_id: c.id, content: box.content });
      toast(box.edit ? 'Comentario actualizado.' : 'Respuesta publicada.'); setBox(null); refreshPending(); reload();
    } catch (e) { error(e); }
  };
  const A = (label: string, onClick: () => void, cls?: string) => <a href="#" className={cls} onClick={(e) => { e.preventDefault(); onClick(); }}>{label}</a>;
  const sep = (items: React.ReactNode[]) => items.map((x, i) => <span key={i}>{i > 0 && ' | '}{x}</span>);

  return (
    <div className="wrap">
      <div className="page-head"><h1>Comentarios</h1></div>
      <div className="list-head">
        <ul className="subsubsub">{TABS.map(([k, l]) => <li key={k}><Link href={qs('/admin/comments', { status: k === 'all' ? '' : k })} className={status === k ? 'current' : undefined}>{l} <span className="count">({data.counts[k] || 0})</span></Link></li>)}</ul>
        <form className="search-box" onSubmit={(e) => { e.preventDefault(); router.push(qs('/admin/comments', { ...q, search: search.trim() })); }}>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar comentarios" /><button className="button">Buscar comentarios</button>
        </form>
      </div>
      <div className="tablenav">
        <div className="actions"><select aria-label="Acciones" value={bulkAction} onChange={(e) => setBulkAction(e.target.value)}><option value="">Acciones</option>
          {binned ? <><option value="pending">Restaurar</option><option value="delete">Borrar permanentemente</option></>
            : <><option value="pending">Desaprobar</option><option value="approved">Aprobar</option><option value="spam">Marcar como spam</option><option value="trash">Enviar a la papelera</option></>}
        </select><button className="button" onClick={() => setStatus(checks.checked, bulkAction)}>Aplicar</button></div>
        {binned && data.items.length > 0 && <div className="actions"><button className="button" onClick={() => setStatus(data.items.map((x) => x.id), 'delete')}>Vaciar {status === 'spam' ? 'spam' : 'papelera'}</button></div>}
        <div className="tablenav-pages"><span className="displaying-num">{data.items.length} elementos</span></div>
      </div>
      <table className="list-table comments-table">
        <thead><tr><td className="check-column"><input type="checkbox" aria-label="Seleccionar todo" {...checks.all(data.items.map((c) => c.id))} /></td><th className="column-author">Autor</th><th className="column-comment column-primary">Comentario</th><th className="column-response">En respuesta a</th><th className="column-date">Enviado el</th></tr></thead>
        <tbody>
          {data.items.length === 0 && <tr className="no-items"><td colSpan={5}>No se han encontrado comentarios.</td></tr>}
          {data.items.map((c) => {
            const acts = c.status === 'trash' || c.status === 'spam'
              ? [A(c.status === 'spam' ? 'No es spam' : 'Restaurar', () => setStatus([c.id], 'pending')), A('Borrar permanentemente', () => setStatus([c.id], 'delete'), 'delete')]
              : [c.status === 'pending' ? A('Aprobar', () => setStatus([c.id], 'approved'), 'approve') : A('Desaprobar', () => setStatus([c.id], 'pending'), 'unapprove'),
                A('Responder', () => setBox({ id: c.id, edit: false, author_name: '', author_email: '', author_url: '', content: '' })),
                A('Editar', () => setBox({ id: c.id, edit: true, author_name: c.author_name, author_email: c.author_email || '', author_url: c.author_url || '', content: c.content })),
                A('Spam', () => setStatus([c.id], 'spam'), 'delete'), A('Papelera', () => setStatus([c.id], 'trash'), 'delete')];
            return [
              <tr key={c.id} className={`comment-row${c.status === 'pending' ? ' unapproved' : ''}`}>
                <th className="check-column"><input type="checkbox" aria-label={`Seleccionar comentario de ${c.author_name}`} {...checks.one(c.id)} /></th>
                <td className="column-author"><div className="c-author"><span className="avatar">{initial(c.author_name)}</span><div><b>{c.author_name}</b>
                  {c.author_url && <a href={c.author_url} target="_blank" rel="nofollow noopener">{c.author_url.replace(/^https?:\/\//, '')}</a>}
                  {c.author_email && <a href={`mailto:${c.author_email}`}>{c.author_email}</a>}</div></div></td>
                <td className="column-comment column-primary">
                  {c.parent_author && <p className="in-reply">En respuesta a <a href={`/${c.post_slug}#comment-${c.parent_id}`} target="_blank" rel="noopener">{c.parent_author}</a>.</p>}
                  <div className="c-text" style={{ whiteSpace: 'pre-line' }}>{c.content}</div><div className="row-actions">{sep(acts)}</div>
                </td>
                <td className="column-response"><a href={legacy(`/${c.post_type}/${c.post_id}`)}><b>{c.post_title || '(sin título)'}</b></a><br /><a href={`/${c.post_slug}`} target="_blank" rel="noopener">Ver {c.post_type === 'page' ? 'página' : 'publicación'}</a></td>
                <td className="column-date"><a href={`/${c.post_slug}#comment-${c.id}`} target="_blank" rel="noopener">{fmtDateTime(c.created)}</a></td>
              </tr>,
              box?.id === c.id && (
                <tr key={`box-${c.id}`} className="inline-edit"><td colSpan={5}><fieldset><legend>{box.edit ? 'Editar comentario' : `Responder a ${c.author_name}`}</legend>
                  {box.edit && <div className="inline-grid">
                    <label>Nombre<input value={box.author_name} onChange={(e) => setBox({ ...box, author_name: e.target.value })} /></label>
                    <label>Correo<input value={box.author_email} onChange={(e) => setBox({ ...box, author_email: e.target.value })} /></label>
                    <label>Web<input value={box.author_url} onChange={(e) => setBox({ ...box, author_url: e.target.value })} /></label>
                  </div>}
                  <textarea autoFocus rows={5} className="full" aria-label="Comentario" value={box.content} onChange={(e) => setBox({ ...box, content: e.target.value })} />
                  <div className="inline-actions"><button className="button button-primary" onClick={() => send(c)}>{box.edit ? 'Actualizar comentario' : c.status === 'pending' ? 'Aprobar y responder' : 'Responder'}</button><button className="button" onClick={() => setBox(null)}>Cancelar</button></div>
                </fieldset></td></tr>
              ),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
