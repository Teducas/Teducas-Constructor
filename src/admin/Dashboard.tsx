'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ErrorNotice, fmtDate, fmtDateTime, Icon, initial, legacy, Loading, useApi, useDocumentTitle, useMe, useToast } from './lib';

type Dash = {
  posts: number; pages: number; comments: number; pending: number; media: number;
  scheduled: { id: number; title: string; published_at: string }[];
  recent: { id: number; title: string; slug: string; published_at: string }[];
  drafts: { id: number; type: string; title: string; modified: string; content: string }[];
  recent_comments: { id: number; author_name: string; content: string; status: string; title: string; slug: string }[];
};
const editLink = (type: string, id: number) => legacy(`/${type}/${id}`);

function Tile({ href, n, label, icon, hl = false }: { href: string; n: number; label: string; icon: string; hl?: boolean }) {
  const inner = <><span className="stat-ico"><Icon name={icon} /></span><b>{n}</b><span>{label}</span></>;
  return href.startsWith('/admin/clasico') || href === '/' ? <a className={`stat${hl ? ' hl' : ''}`} href={href}>{inner}</a> : <Link className={`stat${hl ? ' hl' : ''}`} href={href}>{inner}</Link>;
}

export function Dashboard({ welcomeParam }: { welcomeParam: boolean }) {
  useDocumentTitle('Panel');
  const { me, can } = useMe();
  const { toast, error } = useToast();
  const { data: d, error: err, reload } = useApi<Dash>('/api/dashboard');
  const [welcome, setWelcome] = useState(false);
  const [draft, setDraft] = useState({ title: '', content: '' });
  useEffect(() => { let hidden = false; try { hidden = localStorage.getItem('prensa:welcome') === 'hidden'; } catch { /* */ } setWelcome(can('manage_options') && (welcomeParam || !hidden)); }, [welcomeParam]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!d) return <div className="wrap"><Loading /></div>;
  const hour = new Date().getHours();
  const hello = hour < 13 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
  const hideWelcome = () => { try { localStorage.setItem('prensa:welcome', 'hidden'); } catch { /* */ } setWelcome(false); };
  const saveDraft = async (e: FormEvent) => {
    e.preventDefault();
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const content = draft.content.trim().split(/\n{2,}/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    if (!draft.title && !content) return;
    try { await api('POST', '/api/posts', { type: 'post', title: draft.title, content, status: 'draft' }); toast('Borrador guardado.'); setDraft({ title: '', content: '' }); reload(); } catch (e2) { error(e2); }
  };
  return (
    <div className="wrap">
      <section className="hero">
        <div className="hero-text"><p className="eyebrow">{new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>{hello}, {(me.display_name || me.login).split(' ')[0]}.</h1><p className="lead">Esto es lo que está pasando en <b>{me.site.name}</b>.</p></div>
        <div className="hero-actions">
          {can('edit_posts') && <a className="button button-primary button-large" href={legacy('/post-new')}><Icon name="plus" />Nueva publicación</a>}
          <a className="button button-large" href="/" target="_blank" rel="noopener"><Icon name="external" />Ver sitio</a>
        </div>
      </section>
      <div className="stat-row">
        <Tile href={can('edit_posts') ? '/admin/posts' : '/'} n={d.posts} label={d.posts === 1 ? 'publicación' : 'publicaciones'} icon="posts" />
        {can('edit_pages') && <Tile href="/admin/pages" n={d.pages} label={d.pages === 1 ? 'página' : 'páginas'} icon="pages" />}
        <Tile href={can('moderate_comments') ? '/admin/comments' : '/'} n={d.comments} label="comentarios" icon="comments" />
        {can('moderate_comments') && <Tile href="/admin/comments?status=pending" n={d.pending} label="por revisar" icon="bell" hl={d.pending > 0} />}
        {can('upload') && <Tile href={legacy('/media')} n={d.media} label={d.media === 1 ? 'archivo' : 'archivos'} icon="media" />}
      </div>
      {welcome && (
        <section className="welcome-panel">
          <div className="welcome-head"><div><p className="eyebrow">Primeros pasos</p><h2>Deja tu sitio listo en tres pasos</h2></div><button className="button-link" onClick={hideWelcome}>Ocultar</button></div>
          <ol className="welcome-cols">
            <li><span className="step">1</span><h3>Escribe tu primera publicación</h3><p>Combina texto, imágenes, citas y botones con el editor por bloques.</p><a className="button button-primary" href={legacy('/post-new')}>Empezar a escribir</a></li>
            <li><span className="step">2</span><h3>Dale tu estilo</h3><p>Ajusta nombre, color y estructura con vista previa en directo.</p><a className="button" href={legacy('/customize')}>Abrir el estudio</a></li>
            <li><span className="step">3</span><h3>Ordena la navegación</h3><p>Crea páginas como «Cursos» o «Contacto» y colócalas en el menú.</p><a className="button" href={legacy('/menus')}>Editar navegación</a></li>
          </ol>
        </section>
      )}
      <div className="dash-grid">
        <section className="postbox"><h2>Actividad</h2>
          {d.scheduled.length > 0 && <><h3>Programadas próximamente</h3><ul className="activity">{d.scheduled.map((p) => <li key={p.id}><span>{fmtDateTime(p.published_at)}</span><a href={editLink('post', p.id)}>{p.title || '(sin título)'}</a></li>)}</ul></>}
          <h3>Publicadas recientemente</h3>
          <ul className="activity">{d.recent.length ? d.recent.map((p) => <li key={p.id}><span>{fmtDate(p.published_at)}</span><a href={can('edit_posts') ? editLink('post', p.id) : '/' + p.slug}>{p.title || '(sin título)'}</a></li>) : <li className="muted">Aún no hay publicaciones publicadas.</li>}</ul>
          <h3>Comentarios recientes</h3>
          <ul className="activity-comments">{d.recent_comments.length ? d.recent_comments.map((c) => (
            <li key={c.id} className={c.status === 'pending' ? 'unapproved' : undefined}><span className="avatar">{initial(c.author_name)}</span>
              <div><p>De <b>{c.author_name}</b> en <a href={`/${c.slug}#comment-${c.id}`} target="_blank" rel="noopener">{c.title}</a>{c.status === 'pending' && <> <span className="post-state">[Pendiente]</span></>}</p><p className="excerpt">{c.content.slice(0, 140)}</p></div></li>
          )) : <li className="muted">Sin comentarios todavía.</li>}</ul>
        </section>
        {can('edit_posts') && (
          <section className="postbox"><h2>Idea rápida</h2>
            <form className="form-stack" onSubmit={saveDraft}>
              <label>Título<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} autoComplete="off" /></label>
              <label>Contenido<textarea rows={4} placeholder="¿Qué se te está ocurriendo?" value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} /></label>
              <div><button className="button button-primary">Guardar borrador</button></div>
            </form>
            {d.drafts.length > 0 && (
              <><h3>Tus borradores recientes <Link href="/admin/posts?status=draft">Ver todos (borradores)</Link></h3>
                <ul className="drafts">{d.drafts.map((x) => <li key={x.id}><a href={editLink(x.type, x.id)}>{x.title || '(sin título)'}</a> <time>{fmtDate(x.modified)}</time><p>{x.content}</p></li>)}</ul></>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
