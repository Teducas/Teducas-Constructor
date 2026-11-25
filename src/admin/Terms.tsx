'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, ErrorNotice, Loading, qs, useApi, useChecks, useDocumentTitle, useToast } from './lib';

type Term = { id: number; name: string; slug: string; description: string; parent_id: number; count: number };
type TreeTerm = Term & { depth: number };

function termTree(terms: Term[]): TreeTerm[] {
  const by: Record<number, Term[]> = {};
  for (const t of terms) (by[t.parent_id] ||= []).push(t);
  const out: TreeTerm[] = []; const seen = new Set<number>();
  const walk = (pid: number, depth: number) => { for (const t of by[pid] || []) { if (seen.has(t.id)) continue; seen.add(t.id); out.push({ ...t, depth }); walk(t.id, depth + 1); } };
  walk(0, 0);
  for (const t of terms) if (!seen.has(t.id)) out.push({ ...t, depth: 0 });
  return out;
}

function ParentSelect({ tree, value, exclude = 0, onChange }: { tree: TreeTerm[]; value: number; exclude?: number; onChange: (v: number) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
      <option value={0}>Ninguna</option>
      {tree.filter((t) => t.id !== exclude).map((t) => <option key={t.id} value={t.id}>{'   '.repeat(t.depth)}{t.name}</option>)}
    </select>
  );
}

export function Terms({ tax, q }: { tax: 'category' | 'post_tag'; q: Record<string, string | undefined> }) {
  const isCat = tax === 'category';
  const L = isCat ? { plural: 'Categorías', one: 'categoría', base: '/admin/categories', pub: '/category/' } : { plural: 'Etiquetas', one: 'etiqueta', base: '/admin/tags', pub: '/tag/' };
  useDocumentTitle(L.plural);
  const router = useRouter();
  const { toast, error } = useToast();
  const { data: terms, error: err, reload } = useApi<Term[]>(`/api/terms?taxonomy=${tax}${q.search ? '&search=' + encodeURIComponent(q.search) : ''}`);
  const empty = { name: '', slug: '', parent_id: 0, description: '' };
  const [add, setAdd] = useState(empty);
  const [edit, setEdit] = useState<(typeof empty & { id: number }) | null>(null);
  const [search, setSearch] = useState(q.search || '');
  const [bulkAction, setBulkAction] = useState('');
  const checks = useChecks();

  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!terms) return <div className="wrap"><Loading /></div>;
  const tree = termTree(terms);
  const list = isCat && !q.search ? tree : terms.map((t) => ({ ...t, depth: 0 }));
  const defaultId = isCat && terms.length ? Math.min(...terms.map((t) => t.id)) : 0;
  const deletable = list.filter((t) => t.id !== defaultId).map((t) => t.id);

  const submitAdd = async (e: FormEvent) => {
    e.preventDefault();
    try { await api('POST', '/api/terms', { ...add, taxonomy: tax }); toast(`${isCat ? 'Categoría añadida' : 'Etiqueta añadida'}.`); setAdd(empty); reload(); } catch (e2) { error(e2); }
  };
  const del = async (ids: number[]) => {
    if (!ids.length || !confirm(`¿Borrar ${ids.length} ${ids.length === 1 ? L.one : L.plural.toLowerCase()}?`)) return;
    try { for (const id of ids) await api('DELETE', '/api/terms/' + id); toast('Borrado.'); } catch (e2) { error(e2); }
    checks.clear(); reload();
  };
  const saveEdit = async () => {
    if (!edit) return;
    const { id, ...body } = edit;
    try { await api('PUT', '/api/terms/' + id, body); toast('Actualizado.'); setEdit(null); reload(); } catch (e2) { error(e2); }
  };
  const startEdit = (t: Term) => (e: React.MouseEvent) => { e.preventDefault(); setEdit({ id: t.id, name: t.name, slug: t.slug, parent_id: t.parent_id, description: t.description || '' }); };

  return (
    <div className="wrap">
      <div className="page-head"><h1>{L.plural}</h1></div>
      <div className="col-wrap">
        <div className="col-left"><h2>Añadir nueva {L.one}</h2>
          <form className="form-stack" onSubmit={submitAdd}>
            <label>Nombre<input required maxLength={100} value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} /><small>El nombre es como aparecerá en tu sitio.</small></label>
            <label>Slug<input value={add.slug} onChange={(e) => setAdd({ ...add, slug: e.target.value })} /><small>El «slug» es la versión amigable de la URL del nombre. Suele estar en minúsculas y contiene solo letras, números y guiones.</small></label>
            {isCat && <label>Categoría superior<ParentSelect tree={tree} value={add.parent_id} onChange={(v) => setAdd({ ...add, parent_id: v })} /><small>Las categorías pueden tener jerarquía, como «Jazz» dentro de «Música».</small></label>}
            <label>Descripción<textarea rows={4} value={add.description} onChange={(e) => setAdd({ ...add, description: e.target.value })} /><small>La descripción puede mostrarse en el archivo de la {L.one}.</small></label>
            <div><button className="button button-primary">Añadir nueva {L.one}</button></div>
          </form>
        </div>
        <div className="col-right">
          <div className="list-head"><span />
            <form className="search-box" onSubmit={(e) => { e.preventDefault(); router.push(qs(L.base, { search: search.trim() })); }}>
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={`Buscar ${L.plural.toLowerCase()}`} /><button className="button">Buscar {L.plural.toLowerCase()}</button>
            </form>
          </div>
          <div className="tablenav">
            <div className="actions"><select aria-label="Acciones" value={bulkAction} onChange={(e) => setBulkAction(e.target.value)}><option value="">Acciones</option><option value="delete">Borrar</option></select>
              <button className="button" onClick={() => bulkAction === 'delete' && del(checks.checked)}>Aplicar</button></div>
            <div className="tablenav-pages"><span className="displaying-num">{terms.length} elementos</span></div>
          </div>
          <table className="list-table">
            <thead><tr><td className="check-column"><input type="checkbox" aria-label="Seleccionar todo" {...checks.all(deletable)} /></td><th className="column-primary">Nombre</th><th>Descripción</th><th>Slug</th><th className="num">Cantidad</th></tr></thead>
            <tbody>
              {list.length === 0 && <tr className="no-items"><td colSpan={5}>No se han encontrado {L.plural.toLowerCase()}.</td></tr>}
              {list.map((t) => edit?.id === t.id ? (
                <tr key={t.id} className="inline-edit"><td colSpan={5}><fieldset><legend>Edición rápida</legend>
                  <div className="inline-grid">
                    <label>Nombre<input autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
                    <label>Slug<input value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></label>
                    {isCat && <label>Superior<ParentSelect tree={tree} value={edit.parent_id} exclude={t.id} onChange={(v) => setEdit({ ...edit, parent_id: v })} /></label>}
                    <label className="wide">Descripción<textarea rows={2} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
                  </div>
                  <div className="inline-actions"><button className="button button-primary" onClick={saveEdit}>Actualizar {L.one}</button><button className="button" onClick={() => setEdit(null)}>Cancelar</button></div>
                </fieldset></td></tr>
              ) : (
                <tr key={t.id}>
                  <th className="check-column">{t.id !== defaultId && <input type="checkbox" aria-label={`Seleccionar ${t.name}`} {...checks.one(t.id)} />}</th>
                  <td className="column-primary"><strong><a className="row-title" href="#" onClick={startEdit(t)}>{'— '.repeat(t.depth)}{t.name}</a></strong>
                    <div className="row-actions"><a href="#" onClick={startEdit(t)}>Editar</a>{t.id !== defaultId && <> | <a href="#" className="delete" onClick={(e) => { e.preventDefault(); del([t.id]); }}>Borrar</a></>} | <a href={L.pub + t.slug} target="_blank" rel="noopener">Ver</a></div></td>
                  <td>{t.description || <span className="muted">—</span>}</td><td>{t.slug}</td>
                  <td className="num"><Link href={qs('/admin/posts', isCat ? { category: t.id } : { search: t.name })}>{t.count}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
          {isCat && <p className="description">Al borrar una categoría, las publicaciones que solo tenían esa categoría se asignan a la categoría por defecto (<b>{terms.find((t) => t.id === defaultId)?.name || ''}</b>), que no se puede borrar.</p>}
        </div>
      </div>
    </div>
  );
}
