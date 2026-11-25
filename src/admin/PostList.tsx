'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ErrorNotice, fmtDateTime, fmtMonth, Icon, legacy, Loading, Pager, qs, useApi, useDocumentTitle, useMe, useToast } from './lib';

type Row = {
  id: number; title: string; status: string; link: string; author_id: number; author_name: string; parent_id: number; sticky: boolean; has_builder: boolean;
  categories: { id: number; name: string }[]; tags: { id: number; name: string }[]; comment_count: number; modified: string; published_at: string;
};
type ListData = { items: Row[]; total: number; pages: number; counts: Record<string, number>; months: string[] };
type Q = Record<string, string | undefined>;

const STAT: [string, string][] = [['all', 'Todos'], ['mine', 'Míos'], ['publish', 'Publicadas'], ['future', 'Programadas'], ['draft', 'Borradores'], ['pending', 'Pendientes'], ['private', 'Privadas'], ['trash', 'Papelera']];
const STATE: Record<string, string> = { draft: 'Borrador', pending: 'Pendiente', private: 'Privada', future: 'Programada' };
const BULK_MSG: Record<string, string> = { trash: 'movido(s) a la papelera', restore: 'restaurado(s) de la papelera', delete: 'borrado(s) permanentemente', publish: 'publicado(s)', draft: 'pasado(s) a borrador' };

export function PostList({ type, q }: { type: 'post' | 'page'; q: Q }) {
  const isPage = type === 'page';
  const L = isPage
    ? { plural: 'Páginas', base: '/admin/pages', newHref: legacy('/builder-new'), one: 'página' }
    : { plural: 'Publicaciones', base: '/admin/posts', newHref: legacy('/post-new'), one: 'publicación' };
  useDocumentTitle(L.plural);
  const { me, can } = useMe();
  const { toast, error } = useToast();
  const router = useRouter();
  const params = new URLSearchParams(Object.entries({ type, ...q }).filter(([, v]) => v) as [string, string][]).toString();
  const { data, error: err, reload } = useApi<ListData>('/api/posts?' + params);
  const cats = useApi<{ id: number; name: string }[]>(isPage ? null : '/api/terms?taxonomy=category').data || [];
  const [checked, setChecked] = useState<number[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [filters, setFilters] = useState({ month: q.month || '', category: q.category || '' });
  const [search, setSearch] = useState(q.search || '');

  const status = q.status || (q.author ? 'mine' : 'all');
  const page = Number(q.page) || 1;
  const inTrash = status === 'trash';
  const link = (changes: Q) => qs(L.base, { ...q, page: '', ...changes });
  const sortLink = (col: string) => link({ orderby: col, order: q.orderby === col && q.order === 'asc' ? 'desc' : 'asc' });
  const sortCls = (col: string) => (q.orderby === col ? `sorted ${q.order === 'asc' ? 'asc' : 'desc'}` : 'sortable');
  const editHref = (p: Row) => (isPage ? legacy(`/builder/${p.id}`) : legacy(`/post/${p.id}`));

  async function bulk(ids: number[], action: string) {
    if (!ids.length || !action) return;
    if (action === 'delete' && !confirm(`Vas a borrar permanentemente ${ids.length} elemento(s). Esta acción no se puede deshacer. ¿Continuar?`)) return;
    try {
      await api('POST', '/api/posts/bulk', { ids, action });
      const undo = async () => { try { await api('POST', '/api/posts/bulk', { ids, action: 'restore' }); toast('Restaurado como borrador.'); reload(); } catch (e) { error(e); } };
      toast(<>{ids.length} {ids.length === 1 ? 'elemento' : 'elementos'} {BULK_MSG[action]}.{action === 'trash' && <> <a href="#" onClick={(e) => { e.preventDefault(); undo(); }}>Deshacer</a></>}</>);
      setChecked([]); reload();
    } catch (e) { error(e); }
  }
  async function emptyTrash() {
    try { const r = await api<ListData>('GET', `/api/posts?type=${type}&status=trash&per_page=100`); await bulk(r.items.map((p) => p.id), 'delete'); } catch (e) { error(e); }
  }

  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!data) return <div className="wrap"><Loading /></div>;
  const cols = isPage ? 5 : 7;
  const allChecked = data.items.length > 0 && checked.length === data.items.length;
  return (
    <div className="wrap">
      <div className="page-head"><h1>{L.plural}</h1><a className="page-title-action" href={L.newHref}>Añadir nueva {L.one}</a></div>
      {q.search && <p className="subtitle">Resultados de búsqueda de: <b>{q.search}</b></p>}
      <div className="list-head">
        <ul className="subsubsub">{STAT.filter(([k]) => k === 'all' || k === 'mine' || data.counts[k]).map(([k, label]) => {
          const n = k === 'mine' ? data.counts.mine : data.counts[k] || 0;
          if (k === 'mine' && (n === data.counts.all || !n)) return null;
          const href = k === 'mine' ? qs(L.base, { author: me.id }) : qs(L.base, { status: k === 'all' ? '' : k });
          return <li key={k}><Link href={href} className={status === k ? 'current' : undefined}>{label} <span className="count">({n})</span></Link></li>;
        })}</ul>
        <form className="search-box" onSubmit={(e) => { e.preventDefault(); router.push(link({ search: search.trim() })); }}>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={`Buscar ${L.plural.toLowerCase()}`} />
          <button className="button">Buscar {L.plural.toLowerCase()}</button>
        </form>
      </div>
      <div className="tablenav">
        <div className="actions">
          <select aria-label="Acciones" value={bulkAction} onChange={(e) => setBulkAction(e.target.value)}>
            <option value="">Acciones</option>
            {inTrash ? <><option value="restore">Restaurar</option><option value="delete">Borrar permanentemente</option></>
              : <><option value="trash">Enviar a la papelera</option>{can('publish') && <option value="publish">Publicar</option>}<option value="draft">Pasar a borrador</option></>}
          </select>
          <button className="button" onClick={() => bulk(checked, bulkAction)}>Aplicar</button>
        </div>
        <div className="actions">
          <select aria-label="Filtrar por fecha" value={filters.month} onChange={(e) => setFilters({ ...filters, month: e.target.value })}>
            <option value="">Todas las fechas</option>{data.months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
          </select>
          {!isPage && (
            <select aria-label="Filtrar por categoría" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
              <option value="">Todas las categorías</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <button className="button" onClick={() => router.push(link(filters))}>Filtrar</button>
          {inTrash && data.total > 0 && <button className="button" onClick={emptyTrash}>Vaciar papelera</button>}
        </div>
        <Pager page={page} pages={data.pages} total={data.total} href={(n) => link({ page: String(n) })} />
      </div>
      <table className="list-table">
        <thead><tr>
          <td className="check-column"><input type="checkbox" aria-label="Seleccionar todo" checked={allChecked} onChange={(e) => setChecked(e.target.checked ? data.items.map((p) => p.id) : [])} /></td>
          <th className={`column-title column-primary ${sortCls('title')}`}><Link href={sortLink('title')}>Título</Link></th><th className="column-author">Autor</th>
          {!isPage && <><th className="column-categories">Categorías</th><th className="column-tags">Etiquetas</th></>}
          <th className="column-comments" title="Comentarios"><Icon name="comments" /></th><th className={`column-date ${sortCls('date')}`}><Link href={sortLink('date')}>Fecha</Link></th>
        </tr></thead>
        <tbody>
          {data.items.length === 0 && <tr className="no-items"><td colSpan={cols}>No se han encontrado {L.plural.toLowerCase()}{inTrash ? ' en la papelera' : ''}.</td></tr>}
          {data.items.map((p) => {
            const st = STATE[p.status];
            const dateLabel = p.status === 'publish' ? 'Publicada' : p.status === 'future' ? 'Programada' : 'Última modificación';
            const act = (action: string) => (e: React.MouseEvent) => { e.preventDefault(); bulk([p.id], action); };
            return (
              <tr key={p.id} className={`status-${p.status}`}>
                <th className="check-column"><input type="checkbox" aria-label={`Seleccionar ${p.title}`} checked={checked.includes(p.id)} onChange={(e) => setChecked(e.target.checked ? [...checked, p.id] : checked.filter((x) => x !== p.id))} /></th>
                <td className="column-title column-primary">
                  <strong>{isPage && p.parent_id ? '— ' : ''}{inTrash ? (p.title || '(sin título)') : <a className="row-title" href={editHref(p)}>{p.title || '(sin título)'}</a>}
                    {st && <> — <span className="post-state">{st}</span></>}{p.has_builder && <> <span className="post-state builder">Constructor</span></>}{p.sticky && <> — <span className="post-state">Fijada</span></>}</strong>
                  <div className="row-actions">
                    {inTrash ? <><a href="#" onClick={act('restore')}>Restaurar</a> | <a href="#" className="delete" onClick={act('delete')}>Borrar permanentemente</a></>
                      : isPage ? <><a href={legacy(`/builder/${p.id}`)}><b>Editar con el constructor</b></a>{!p.has_builder && <> | <a href={legacy(`/page/${p.id}`)}>Editor de bloques</a></>} | <a href="#" className="delete" onClick={act('trash')}>Papelera</a> | <a href={p.link} target="_blank" rel="noopener">{p.status === 'publish' ? 'Ver' : 'Vista previa'}</a></>
                        : <><a href={legacy(`/post/${p.id}`)}>Editar</a> | <a href="#" className="delete" onClick={act('trash')}>Papelera</a> | <a href={p.link} target="_blank" rel="noopener">{p.status === 'publish' ? 'Ver' : 'Vista previa'}</a></>}
                  </div>
                </td>
                <td className="column-author"><Link href={link({ author: String(p.author_id), status: '' })}>{p.author_name}</Link></td>
                {!isPage && <>
                  <td className="column-categories">{p.categories.length ? p.categories.map((c, i) => <span key={c.id}>{i > 0 && ', '}<Link href={link({ category: String(c.id) })}>{c.name}</Link></span>) : '—'}</td>
                  <td className="column-tags">{p.tags.map((t) => t.name).join(', ') || '—'}</td>
                </>}
                <td className="column-comments"><span className={`comment-bubble${p.comment_count ? '' : ' zero'}`}>{p.comment_count}</span></td>
                <td className="column-date">{dateLabel}<br />{fmtDateTime(p.status === 'draft' || p.status === 'pending' ? p.modified : p.published_at)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="tablenav bottom"><Pager page={page} pages={data.pages} total={data.total} href={(n) => link({ page: String(n) })} /></div>
    </div>
  );
}
