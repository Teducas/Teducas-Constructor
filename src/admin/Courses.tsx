'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ErrorNotice, fmtDate, fmtDateTime, Icon, initial, Loading, Modal, qs, useApi, useDocumentTitle, useMe, useToast, useUnsavedGuard } from './lib';
import { MediaPicker } from './Media';
import { RichEditor } from './Rich';

const LEVEL_OPTS: [string, string][] = [['', 'Sin especificar'], ['inicial', 'Inicial'], ['intermedio', 'Intermedio'], ['avanzado', 'Avanzado']];
const ORDER_ST: Record<string, string> = { paid: 'Pagado', pending: 'Pendiente', failed: 'Fallido', refunded: 'Reembolsado' };
const PROVIDER_LBL: Record<string, string> = { stripe: 'Stripe', square: 'Square', demo: 'Prueba', free: 'Gratis', manual: 'Manual' };

type CourseRow = { id: number; title: string; subtitle: string; status: string; cover_url: string; lessons: number; students: number; price_label: string; revenue_label: string };
type Lesson = { id: number; title: string; video_url: string; duration_min: number; is_preview: boolean; content: string; attachment_media: number; attachment_url: string };
type Course = {
  id?: number; title: string; subtitle: string; description: string; price_cents: number; currency: string; level: string; status: string;
  cover_media: number; cover_url: string; slug: string; link?: string; lessons: Lesson[]; students: number;
};
type PaySettings = {
  currency: string; currencies: string[]; providers: string[];
  stripe: { enabled: boolean; publishable_key: string; secret_key_set: boolean; secret_key_hint?: string; webhook_secret_set: boolean; webhook_secret_hint?: string; connect: null | { account_id: string; name?: string; livemode: boolean; connected_at: string } };
  square: { enabled: boolean; environment: string; location_id: string; access_token_set: boolean; access_token_hint?: string; webhook_signature_key_set: boolean; webhook_signature_key_hint?: string;
    oauth: null | { merchant_id?: string; business_name?: string; environment: string; connected_at: string; location_id: string; locations: { id: string; name: string; currency: string }[] } };
  demo: { enabled: boolean }; platform: { stripe_ready: boolean; square_ready: boolean; via_hub: boolean };
};

// ================= listado de cursos =================
export function Courses({ q }: { q: Record<string, string | undefined> }) {
  useDocumentTitle('Cursos');
  const { data: list, error } = useApi<CourseRow[]>('/api/courses');
  if (error) return <div className="wrap"><ErrorNotice message={error} /></div>;
  if (!list) return <div className="wrap"><Loading /></div>;
  const status = q.status || 'all';
  const shown = status === 'all' ? list : list.filter((c) => c.status === status);
  const count = (s: string) => list.filter((c) => c.status === s).length;
  return (
    <div className="wrap">
      <div className="page-head"><h1>Cursos</h1><Link className="page-title-action" href="/admin/courses/new">Nuevo curso</Link><a className="button" href="/cursos" target="_blank" rel="noopener"><Icon name="external" />Ver catálogo</a></div>
      <div className="list-head"><ul className="subsubsub">{([['all', 'Todos', list.length], ['publish', 'Publicados', count('publish')], ['draft', 'Borradores', count('draft')]] as [string, string, number][]).map(([k, l, n]) => (
        <li key={k}><Link href={qs('/admin/courses', { status: k === 'all' ? '' : k })} className={status === k ? 'current' : undefined}>{l} <span className="count">({n})</span></Link></li>
      ))}</ul></div>
      {shown.length ? (
        <div className="course-grid">{shown.map((c) => (
          <Link key={c.id} className="course-card" href={`/admin/courses/${c.id}`}>
            <div className="course-cover">{c.cover_url ? <img src={c.cover_url} alt="" /> : <span><Icon name="course" /></span>}<span className={`course-status ${c.status}`}>{c.status === 'publish' ? 'Publicado' : 'Borrador'}</span></div>
            <div className="course-body"><b>{c.title}</b><span className="muted">{c.subtitle || ''}</span>
              <div className="course-stats"><span><Icon name="play" />{c.lessons} lecciones</span><span><Icon name="users" />{c.students} alumnos</span></div>
              <div className="course-foot"><span className="course-price">{c.price_label}</span><span className="muted">Ingresos: {c.revenue_label === 'Gratis' ? '—' : c.revenue_label}</span></div></div>
          </Link>
        ))}</div>
      ) : (
        <div className="empty-state"><Icon name="course" /><h2>{list.length ? 'No hay cursos en este estado' : 'Crea tu primer curso'}</h2><p className="muted">Añade lecciones con vídeo, texto y materiales descargables, ponle precio y empieza a vender.</p><Link className="button button-primary button-large" href="/admin/courses/new"><Icon name="plus" />Nuevo curso</Link></div>
      )}
    </div>
  );
}

// ================= editor de curso =================
const EMPTY: Course = { title: '', subtitle: '', description: '', price_cents: 0, currency: 'USD', level: '', status: 'draft', cover_media: 0, cover_url: '', slug: '', lessons: [], students: 0 };

export function CourseEdit({ id, tab: initialTab = 'content' }: { id: number | null; tab?: string }) {
  const { can } = useMe();
  const router = useRouter();
  const { toast, error } = useToast();
  const [C, setC] = useState<Course | null>(id ? null : EMPTY);
  const [price, setPrice] = useState('0.00');
  const [pay, setPay] = useState<PaySettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState(initialTab);
  const [dirty, setDirty] = useState(false);
  const [picker, setPicker] = useState(false);
  const [lesson, setLesson] = useState<Lesson | 'new' | null>(null);
  const dragId = useRef<number | null>(null);
  useDocumentTitle(id ? C?.title || 'Curso' : 'Nuevo curso');
  useUnsavedGuard(dirty);

  const load = async () => { const c = await api<Course>('GET', '/api/courses/' + id); setC(c); setPrice((c.price_cents / 100).toFixed(2)); };
  useEffect(() => {
    if (id) load().catch((e) => setErr(e.message));
    if (can('manage_payments')) api<PaySettings>('GET', '/api/payments/settings').then((p) => { setPay(p); if (!id) setC((c) => c && { ...c, currency: p.currency || c.currency }); }, () => {});
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!C) return <div className="wrap"><Loading /></div>;
  const edit = (p: Partial<Course>) => { setC({ ...C, ...p }); setDirty(true); };
  const currencies = pay?.currencies || ['USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'GBP', 'CAD'];
  const switchTab = (t: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (dirty && tab === 'content' && !confirm('Hay cambios sin guardar en el contenido. ¿Cambiar de pestaña igualmente?')) return;
    if (dirty && tab === 'content') load(); // descarta lo no guardado
    setTab(t); setDirty(false); history.replaceState(null, '', `/admin/courses/${id}?tab=${t}`);
  };
  const save = async () => {
    if (!C.title.trim()) return toast('El curso necesita un título.', 'error');
    const body = { title: C.title, subtitle: C.subtitle, description: C.description, status: C.status, price, currency: C.currency, level: C.level, cover_media: C.cover_media, ...(id ? { slug: C.slug } : {}) };
    try {
      const r = id ? await api<Course>('PUT', '/api/courses/' + id, body) : await api<Course>('POST', '/api/courses', body);
      setDirty(false);
      if (!id) { toast('Curso creado. Ahora añade las lecciones.'); router.push(`/admin/courses/${r.id}?tab=lessons`); return; }
      setC({ ...C, ...r }); setPrice((r.price_cents / 100).toFixed(2));
      toast(<>Curso guardado.{r.status === 'publish' && <> <a href={r.link} target="_blank" rel="noopener">Ver curso</a></>}</>);
    } catch (e) { error(e); }
  };
  const del = async () => {
    if (!confirm('¿Borrar este curso y todas sus lecciones? Esta acción no se puede deshacer.')) return;
    try { await api('DELETE', '/api/courses/' + id); setDirty(false); toast('Curso borrado.'); router.push('/admin/courses'); } catch (e) { error(e); }
  };
  const reorder = async (ids: number[]) => {
    try { await api('PUT', `/api/courses/${id}/lessons/order`, { ids }); setC({ ...C, lessons: [...C.lessons].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) }); } catch (e) { error(e); }
  };
  const delLesson = async (l: Lesson) => {
    if (!confirm(`¿Borrar la lección «${l.title}»?`)) return;
    try { await api('DELETE', '/api/lessons/' + l.id); setC({ ...C, lessons: C.lessons.filter((x) => x.id !== l.id) }); toast('Lección borrada.'); } catch (e) { error(e); }
  };
  const onDrop = (e: React.DragEvent, target: Lesson) => {
    const from = dragId.current; if (!from) return;
    e.preventDefault();
    const ids = C.lessons.map((l) => l.id).filter((x) => x !== from);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    let idx = ids.indexOf(target.id); if (e.clientY > r.top + r.height / 2) idx++;
    ids.splice(idx, 0, from); dragId.current = null; reorder(ids);
  };

  return (
    <div className="wrap">
      <div className="page-head"><Link className="button-link" href="/admin/courses">← Cursos</Link></div>
      <div className="page-head"><h1>{id ? C.title || 'Curso' : 'Nuevo curso'}</h1>{id && C.link && <a className="button" href={C.link} target="_blank" rel="noopener"><Icon name="external" />Ver curso</a>}</div>
      {id && <ul className="subsubsub tabs-pill">{([['content', 'Contenido'], ['lessons', `Lecciones (${C.lessons.length})`], ['students', `Alumnos (${C.students})`]] as [string, string][]).map(([k, l]) => (
        <li key={k}><a href="#" className={tab === k ? 'current' : undefined} onClick={switchTab(k)}>{l}</a></li>
      ))}</ul>}
      <div className="course-edit">
        <div className="course-main">
          {tab === 'lessons' && id ? (
            <section className="card-box">
              <div className="box-head"><h3>Lecciones</h3><button className="button button-primary" onClick={() => setLesson('new')}><Icon name="plus" />Añadir lección</button></div>
              {C.lessons.length ? (
                <ol className="lesson-list">{C.lessons.map((l, i) => (
                  <li key={l.id} draggable onDragStart={(e) => { dragId.current = l.id; e.dataTransfer.effectAllowed = 'move'; (e.currentTarget as HTMLElement).classList.add('dragging'); }}
                    onDragEnd={(e) => { dragId.current = null; (e.currentTarget as HTMLElement).classList.remove('dragging'); }} onDragOver={(e) => dragId.current && e.preventDefault()} onDrop={(e) => onDrop(e, l)}>
                    <span className="grip" title="Arrastra para reordenar"><Icon name="grip" /></span><span className="lnum">{i + 1}</span>
                    <div className="linfo"><b>{l.title}</b><span className="muted">{l.video_url ? '🎬 Vídeo' : '📝 Texto'}{l.duration_min ? ` · ${l.duration_min} min` : ''}{l.attachment_media ? ' · 📎 Material' : ''}</span></div>
                    {l.is_preview ? <span className="post-state">Vista previa gratis</span> : <span className="lock-ico" title="Solo alumnos inscritos"><Icon name="lock" /></span>}
                    <span className="lactions">
                      <button className="icon-btn sm" disabled={i === 0} title="Subir" onClick={() => { const ids = C.lessons.map((x) => x.id); [ids[i], ids[i - 1]] = [ids[i - 1], ids[i]]; reorder(ids); }}><Icon name="up" /></button>
                      <button className="icon-btn sm" disabled={i === C.lessons.length - 1} title="Bajar" onClick={() => { const ids = C.lessons.map((x) => x.id); [ids[i], ids[i + 1]] = [ids[i + 1], ids[i]]; reorder(ids); }}><Icon name="down" /></button>
                      <button className="button" onClick={() => setLesson(l)}>Editar</button><button className="icon-btn sm" title="Borrar" onClick={() => delLesson(l)}><Icon name="trash" /></button>
                    </span>
                  </li>
                ))}</ol>
              ) : <div className="empty-state small"><Icon name="play" /><p>Este curso aún no tiene lecciones. Añade la primera: puede ser un vídeo de YouTube o Vimeo, un vídeo subido a la biblioteca o una lección de texto.</p></div>}
              <p className="description">Marca alguna lección como «vista previa gratis» para que cualquier visitante pueda verla antes de comprar.</p>
            </section>
          ) : tab === 'students' && id ? (
            <Students id={id} onChange={(d) => setC({ ...C, students: C.students + d })} />
          ) : (
            <section className="card-box form-stack">
              <label>Título del curso<input value={C.title} placeholder="Ej. Diseño gráfico desde cero" required maxLength={200} onChange={(e) => edit({ title: e.target.value })} /></label>
              <label>Subtítulo<input value={C.subtitle || ''} placeholder="Una frase que resuma lo que aprenderá el alumno" maxLength={300} onChange={(e) => edit({ subtitle: e.target.value })} /></label>
              <div><span className="field-label">Descripción</span><RichEditor value={C.description || ''} placeholder="Explica qué aprenderá el alumno, a quién va dirigido y qué necesita…" onChange={(h) => edit({ description: h })} /></div>
            </section>
          )}
        </div>
        <aside className="course-side">
          <section className="card-box form-stack">
            <h3>Publicación</h3>
            <label>Estado<select value={C.status} onChange={(e) => edit({ status: e.target.value })}><option value="draft">Borrador (oculto)</option><option value="publish">Publicado</option></select></label>
            <div className="price-row">
              <label>Precio<input type="number" min={0} step="0.01" value={price} onChange={(e) => { setPrice(e.target.value); setDirty(true); }} /></label>
              <label>Moneda<select value={C.currency} onChange={(e) => edit({ currency: e.target.value })}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></label>
            </div>
            <small>Pon 0 para que el curso sea gratuito.</small>
            <label>Nivel<select value={C.level || ''} onChange={(e) => edit({ level: e.target.value })}>{LEVEL_OPTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {id && <label>Dirección<div className="slug-row"><span className="slug-prefix">/cursos/</span><input value={C.slug} onChange={(e) => edit({ slug: e.target.value })} /></div></label>}
            <button className="button button-primary button-large" onClick={save}>{id ? 'Guardar cambios' : 'Crear curso'}</button>
            {id && <button className="button-link delete" onClick={del}>Borrar curso</button>}
          </section>
          <section className="card-box form-stack">
            <h3>Portada</h3>
            {C.cover_url ? <img className="cover-prev" src={C.cover_url} alt="" /> : <div className="cover-empty">Sin portada</div>}
            <div className="row-btns"><button className="button" onClick={() => setPicker(true)}>{C.cover_url ? 'Cambiar' : 'Elegir imagen'}</button>{C.cover_url && <button className="button-link delete" onClick={() => edit({ cover_media: 0, cover_url: '' })}>Quitar</button>}</div>
          </section>
          {(!pay || (!pay.stripe.enabled && !pay.square.enabled)) && (
            <div className="notice notice-info"><p>{can('manage_payments') ? <>Aún no has conectado Stripe ni Square. <Link href="/admin/settings/payments">Configurar pagos</Link></> : 'Los pagos los configura un administrador.'}</p></div>
          )}
        </aside>
      </div>
      {picker && <MediaPicker title="Portada del curso" button="Usar como portada" onClose={() => setPicker(false)} onSelect={(m) => edit({ cover_media: m.id, cover_url: m.url })} />}
      {lesson && id && <LessonModal courseId={id} lesson={lesson === 'new' ? null : lesson} onClose={() => setLesson(null)} onSaved={async () => { setLesson(null); await load(); toast('Lección guardada.'); }} />}
    </div>
  );
}

function LessonModal({ courseId, lesson, onClose, onSaved }: { courseId: number; lesson: Lesson | null; onClose: () => void; onSaved: () => void }) {
  const { toast, error } = useToast();
  const [L, setL] = useState(lesson || { title: '', video_url: '', duration_min: 0, is_preview: false, content: '', attachment_media: 0, attachment_url: '' });
  const [attName, setAttName] = useState(lesson?.attachment_url ? lesson.attachment_url.split('/').pop() || '' : '');
  const [pick, setPick] = useState<'video' | 'att' | null>(null);
  const save = async () => {
    const body = { title: L.title, video_url: L.video_url.trim(), duration_min: Number(L.duration_min) || 0, is_preview: L.is_preview, content: L.content, attachment_media: L.attachment_media };
    if (!body.title.trim()) return toast('La lección necesita un título.', 'error');
    try { if (lesson) await api('PUT', '/api/lessons/' + lesson.id, body); else await api('POST', `/api/courses/${courseId}/lessons`, body); onSaved(); } catch (e) { error(e); }
  };
  return (
    <>
      <Modal title={lesson ? 'Editar lección' : 'Nueva lección'} onClose={onClose} footer={<><button className="button" onClick={onClose}>Cancelar</button><button className="button button-primary" onClick={save}>Guardar lección</button></>}>
        <div className="form-stack lesson-form">
          <label>Título<input value={L.title} required maxLength={200} placeholder="Ej. Introducción al color" onChange={(e) => setL({ ...L, title: e.target.value })} /></label>
          <label>Vídeo<div className="copy-row"><input value={L.video_url} placeholder="https://youtu.be/… · https://vimeo.com/… · o elige un MP4" onChange={(e) => setL({ ...L, video_url: e.target.value })} /><button type="button" className="button" onClick={() => setPick('video')}>Biblioteca</button></div><small>Admite YouTube, Vimeo o un vídeo MP4/WebM subido a la biblioteca.</small></label>
          <div className="price-row">
            <label>Duración (minutos)<input type="number" min={0} max={1000} value={L.duration_min || ''} onChange={(e) => setL({ ...L, duration_min: Number(e.target.value) })} /></label>
            <label className="tbf-toggle preview-toggle"><input type="checkbox" checked={L.is_preview} onChange={(e) => setL({ ...L, is_preview: e.target.checked })} /><span />Vista previa gratis</label>
          </div>
          <div><span className="field-label">Contenido de la lección</span><RichEditor value={L.content || ''} placeholder="Notas, explicación, enlaces o ejercicios…" onChange={(h) => setL((x) => ({ ...x, content: h }))} /></div>
          <div><span className="field-label">Material descargable (opcional)</span><div className="row-btns"><span className="att-name muted">{L.attachment_media ? attName : 'Ninguno'}</span><button type="button" className="button" onClick={() => setPick('att')}>Elegir archivo</button>{L.attachment_media > 0 && <button type="button" className="button-link delete" onClick={() => setL({ ...L, attachment_media: 0 })}>Quitar</button>}</div></div>
        </div>
      </Modal>
      {pick === 'video' && <MediaPicker title="Elegir vídeo" button="Usar este vídeo" type="video" onClose={() => setPick(null)} onSelect={(m) => setL((x) => ({ ...x, video_url: m.url }))} />}
      {pick === 'att' && <MediaPicker title="Material descargable" button="Adjuntar" type="" onClose={() => setPick(null)} onSelect={(m) => { setL((x) => ({ ...x, attachment_media: m.id })); setAttName(m.original_name); }} />}
    </>
  );
}

type Student = { id: number; login: string; display_name: string; email: string; source: string; created: string; progress: { done: number; total: number; pct: number } };
function Students({ id, onChange }: { id: number; onChange: (delta: number) => void }) {
  const { toast, error } = useToast();
  const { data: list, error: err, reload } = useApi<Student[]>(`/api/courses/${id}/students`);
  const [who, setWho] = useState('');
  if (err) return <ErrorNotice message={err} />;
  if (!list) return <Loading />;
  const enroll = async (e: FormEvent) => {
    e.preventDefault();
    try { await api('POST', `/api/courses/${id}/students`, { who: who.trim() }); toast('Alumno inscrito.'); setWho(''); onChange(1); reload(); } catch (e2) { error(e2); }
  };
  const remove = async (uid: number) => {
    if (!confirm('¿Quitar el acceso a este alumno?')) return;
    try { await api('DELETE', `/api/courses/${id}/students/${uid}`); onChange(-1); reload(); } catch (e) { error(e); }
  };
  return (
    <section className="card-box">
      <div className="box-head"><h3>Alumnos inscritos</h3>
        <form className="search-box" onSubmit={enroll}><input placeholder="Correo o usuario" aria-label="Correo o usuario" required value={who} onChange={(e) => setWho(e.target.value)} /><button className="button">Inscribir</button></form></div>
      {list.length ? (
        <table className="list-table"><thead><tr><th className="column-primary">Alumno</th><th>Origen</th><th>Progreso</th><th>Desde</th><th /></tr></thead>
          <tbody>{list.map((s) => (
            <tr key={s.id}>
              <td className="column-primary"><div className="user-cell"><span className="avatar">{initial(s.display_name || s.login)}</span><div><b>{s.display_name || s.login}</b><br /><span className="muted">{s.email}</span></div></div></td>
              <td>{PROVIDER_LBL[s.source] || s.source}</td>
              <td><div className="mini-progress"><i style={{ width: s.progress.pct + '%' }} /></div><small>{s.progress.done}/{s.progress.total} · {s.progress.pct}%</small></td>
              <td>{fmtDate(s.created)}</td><td><button className="button-link delete" onClick={() => remove(s.id)}>Quitar acceso</button></td>
            </tr>
          ))}</tbody></table>
      ) : <div className="empty-state small"><p>Todavía no hay alumnos inscritos.</p></div>}
    </section>
  );
}

// ================= ventas =================
type OrdersData = {
  totals: { label: string; n: number; currency: string }[]; counts: Record<string, number>;
  items: { id: number; course_title: string; note?: string; display_name?: string; login?: string; email: string; amount_label: string; provider: string; provider_ref?: string; status: string; paid_at?: string; created: string }[];
};
export function Orders({ q }: { q: Record<string, string | undefined> }) {
  useDocumentTitle('Ventas');
  const { data, error } = useApi<OrdersData>('/api/orders?' + new URLSearchParams({ status: q.status || '' }));
  if (error) return <div className="wrap"><ErrorNotice message={error} /></div>;
  if (!data) return <div className="wrap"><Loading /></div>;
  const status = q.status || 'all';
  const all = Object.values(data.counts).reduce((a, b) => a + b, 0);
  return (
    <div className="wrap">
      <div className="page-head"><h1>Ventas</h1></div>
      <div className="stat-row">
        {data.totals.length ? data.totals.map((t) => <div key={t.currency} className="stat"><span className="stat-ico"><Icon name="cart" /></span><b>{t.label}</b><span>{t.n} {t.n === 1 ? 'venta' : 'ventas'} · {t.currency}</span></div>)
          : <div className="stat"><span className="stat-ico"><Icon name="cart" /></span><b>0</b><span>ventas todavía</span></div>}
        <div className="stat"><span className="stat-ico"><Icon name="bell" /></span><b>{data.counts.pending || 0}</b><span>pendientes</span></div>
      </div>
      <div className="list-head"><ul className="subsubsub">{[['all', 'Todas'], ['paid', 'Pagadas'], ['pending', 'Pendientes'], ['failed', 'Fallidas']].map(([k, l]) => (
        <li key={k}><Link href={qs('/admin/orders', { status: k === 'all' ? '' : k })} className={status === k ? 'current' : undefined}>{l} <span className="count">({k === 'all' ? all : data.counts[k] || 0})</span></Link></li>
      ))}</ul></div>
      <table className="list-table orders-table">
        <thead><tr><th>Pedido</th><th className="column-primary">Curso</th><th>Alumno</th><th>Importe</th><th>Método</th><th>Estado</th><th>Fecha</th></tr></thead>
        <tbody>
          {data.items.length === 0 && <tr className="no-items"><td colSpan={7}>Todavía no hay ventas.</td></tr>}
          {data.items.map((o) => (
            <tr key={o.id}>
              <td>#{o.id}</td><td className="column-primary"><b>{o.course_title}</b>{o.note && <div className="muted small">{o.note}</div>}</td>
              <td>{o.display_name || o.login || '—'}<div className="muted small">{o.email}</div></td>
              <td><b>{o.amount_label}</b></td>
              <td>{PROVIDER_LBL[o.provider] || o.provider}{o.provider_ref && <div className="muted small mono" title={o.provider_ref}>{o.provider_ref.slice(0, 18)}{o.provider_ref.length > 18 ? '…' : ''}</div>}</td>
              <td><span className={`order-st ${o.status}`}>{ORDER_ST[o.status] || o.status}</span></td><td>{fmtDateTime(o.paid_at || o.created)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ================= ajustes de pago =================
function CopyField({ value }: { value: string }) {
  const [ok, setOk] = useState(false);
  return <div className="copy-row"><input readOnly value={value} /><button type="button" className="button" onClick={() => { navigator.clipboard?.writeText(value); setOk(true); setTimeout(() => setOk(false), 1400); }}>{ok ? '¡Copiado!' : 'Copiar'}</button></div>;
}

export function PaymentSettings({ q }: { q: Record<string, string | undefined> }) {
  useDocumentTitle('Pagos');
  const { toast, error } = useToast();
  const [s, setS] = useState<PaySettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [clears, setClears] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [origin, setOrigin] = useState('');
  const reset = (p: PaySettings) => { setS(p); setClears([]); setForm({}); };
  useEffect(() => {
    setOrigin(location.origin);
    api<PaySettings>('GET', '/api/payments/settings').then(reset, (e) => setErr(e.message));
    if (q.connected) toast(`¡${q.connected === 'stripe' ? 'Stripe' : 'Square'} conectado! Ya puedes cobrar tus cursos.`, 'success', 6000);
    if (q.error) toast(q.error, 'error', 9000);
    if (q.connected || q.error) history.replaceState(null, '', '/admin/settings/payments');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!s) return <div className="wrap"><Loading /></div>;
  // Valor actual de un campo: lo escrito en el formulario o lo guardado
  const v = (name: string): string | boolean => {
    if (name in form) return form[name];
    const [a, b] = name.split('.');
    const src = b ? (s as unknown as Record<string, Record<string, unknown>>)[a]?.[b] : (s as unknown as Record<string, unknown>)[a];
    return (src as string | boolean | undefined) ?? '';
  };
  const setF = (name: string, val: string | boolean) => setForm({ ...form, [name]: val });
  const text = (name: string, placeholder = '') => <input name={name} value={String(v(name))} placeholder={placeholder} autoComplete="off" onChange={(e) => setF(name, e.target.value)} />;
  const toggle = (name: string, label: string) => <label className="tbf-toggle"><input type="checkbox" checked={!!v(name)} onChange={(e) => setF(name, e.target.checked)} /><span />{label}</label>;
  const secret = (prov: 'stripe' | 'square', key: string, label: string, ph: string) => {
    const P = s[prov] as unknown as Record<string, unknown>;
    const isSet = !!P[key + '_set'] && !clears.includes(`${prov}.${key}`);
    const name = `${prov}.${key}`;
    return (
      <label>{label}<div className="copy-row">
        <input type="password" autoComplete="off" value={String(form[name] ?? '')} onChange={(e) => setF(name, e.target.value)}
          placeholder={clears.includes(name) ? 'Se borrará al guardar' : isSet ? `Guardado (${P[key + '_hint']}) — escribe para cambiarlo` : ph} />
        {isSet && <button type="button" className="button-link delete" onClick={() => setClears([...clears, name])}>Borrar</button>}
      </div></label>
    );
  };
  const webhook = (prov: string, events: React.ReactNode) => (
    <div className="webhook-url"><span>URL del webhook (en el panel de {prov === 'stripe' ? 'Stripe → Desarrolladores → Webhooks' : 'Square Developer → Webhooks'})</span><CopyField value={`${origin}/webhooks/${prov}`} /><small>Eventos: {events}</small></div>
  );
  const connect = async (prov: string) => {
    setBusy('connect-' + prov);
    try { const r = await api<{ url: string }>('POST', `/api/payments/connect/${prov}/start`); location.href = r.url; } catch (e) { error(e); setBusy(''); }
  };
  const disconnect = async (prov: string) => {
    const name = prov === 'stripe' ? 'Stripe' : 'Square';
    if (!confirm(`¿Desconectar ${name}? Dejarás de poder cobrar con ${name} hasta que vuelvas a conectarlo.`)) return;
    try { reset(await api<PaySettings>('POST', `/api/payments/connect/${prov}/disconnect`)); toast(`${name} desconectado.`); } catch (e) { error(e); }
  };
  const test = async (prov: string) => {
    setBusy('test-' + prov);
    try { const r = await api<{ message: string }>('POST', '/api/payments/test', { provider: prov }); toast(r.message, 'success', 8000); } catch (e) { error(e); }
    setBusy('');
  };
  const testBtn = (prov: string) => <button type="button" className="button" disabled={busy === 'test-' + prov} onClick={() => test(prov)}>{busy === 'test-' + prov ? 'Probando…' : 'Probar conexión'}</button>;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // Solo se envían las secciones con cambios (una sección vacía cambiaría valores en el servidor)
    const body: Record<string, unknown> = {};
    const sec = (a: string) => (body[a] ||= {}) as Record<string, unknown>;
    for (const [k, val] of Object.entries(form)) { const [a, b] = k.split('.'); if (b) sec(a)[b] = val; else body[a] = val; }
    for (const k of clears) { const [a, b] = k.split('.'); sec(a)['clear_' + b] = true; }
    const st = body.stripe as Record<string, unknown> | undefined; const sq = body.square as Record<string, unknown> | undefined;
    if (st && !('enabled' in st) && st.secret_key && !s.stripe.secret_key_set) st.enabled = true;
    if (sq && !('enabled' in sq) && sq.access_token && !s.square.access_token_set) sq.enabled = true;
    try { reset(await api<PaySettings>('PUT', '/api/payments/settings', body)); toast('Ajustes de pago guardados.'); } catch (e2) { error(e2); }
  };

  const live = s.providers.filter((p) => p !== 'demo');
  const sc = s.stripe.connect; const sqo = s.square.oauth;
  const connectBtn = (prov: 'stripe' | 'square', ready: boolean) => (
    <button type="button" className={`connect-btn ${prov}`} disabled={!ready || busy === 'connect-' + prov} onClick={() => connect(prov)}><span>{busy === 'connect-' + prov ? 'Abriendo…' : `Conectar con ${prov === 'stripe' ? 'Stripe' : 'Square'}`}</span></button>
  );
  const notReady = 'La conexión con un clic aún no está activada en este servidor (falta la configuración de plataforma de Teducas). Mientras tanto, usa las claves.';

  return (
    <div className="wrap">
      <div className="page-head"><h1>Pagos</h1></div>
      <div className={`pay-status${live.length ? ' ok' : ''}`}>{live.length ? <>✓ Cobrando con <b>{live.map((p) => (p === 'stripe' ? 'Stripe' : 'Square')).join(' y ')}</b></> : 'Aún no hay ninguna pasarela real conectada'}{s.providers.includes('demo') && <> · <span className="warn">la pasarela de prueba está activa</span></>}</div>
      <p className="description">Las credenciales se guardan <b>cifradas</b> y nunca se vuelven a mostrar. Los datos de las tarjetas no pasan por tu servidor: el alumno paga en la página segura de cada pasarela. Teducas no cobra comisión: solo se aplica la tarifa de cada proveedor.</p>
      <form className="pay-grid" autoComplete="off" onSubmit={submit}>
        <section className="card-box form-stack provider-box">
          <div className="box-head"><h3><span className="prov-logo stripe" aria-hidden="true">S</span>Stripe</h3>{(sc || s.stripe.secret_key_set) && toggle('stripe.enabled', 'Activado')}</div>
          {sc ? <>
            <div className="connected-box"><span className="conn-dot" /><div><b>Conectado{sc.name ? ' a ' + sc.name : ''}</b><small>{sc.account_id} · {sc.livemode ? 'modo real' : 'modo de prueba'} · desde {fmtDate(sc.connected_at)}</small></div></div>
            <p className="muted small">Teducas no cobra comisión: solo se aplica la tarifa de Stripe.</p>
            <div className="row-btns">{testBtn('stripe')}<button type="button" className="button-link delete" onClick={() => disconnect('stripe')}>Desconectar</button></div>
            <p className="muted small">No hace falta configurar webhooks: los avisos de pago llegan a través de la plataforma Teducas.</p>
          </> : <>
            {connectBtn('stripe', s.platform.stripe_ready)}
            <p className="muted small">{s.platform.stripe_ready ? 'Inicia sesión en Stripe (o crea tu cuenta), autoriza a Teducas y volverás aquí ya conectado. Sin copiar claves.' : notReady}</p>
            <details className="manual" open={!s.platform.stripe_ready || s.stripe.secret_key_set}><summary>{s.platform.stripe_ready ? 'Prefiero configurar con claves' : 'Configurar con claves'}</summary>
              <div className="form-stack manual-keys">
                <label>Clave publicable{text('stripe.publishable_key', 'pk_test_…')}</label>
                {secret('stripe', 'secret_key', 'Clave secreta', 'sk_test_…')}
                {secret('stripe', 'webhook_secret', 'Secreto de firma del webhook', 'whsec_…')}
                {webhook('stripe', <><code>checkout.session.completed</code>, <code>checkout.session.async_payment_succeeded</code>, <code>checkout.session.expired</code></>)}
              </div>
              {s.stripe.secret_key_set && testBtn('stripe')}
            </details>
          </>}
        </section>
        <section className="card-box form-stack provider-box">
          <div className="box-head"><h3><span className="prov-logo square" aria-hidden="true">■</span>Square</h3>{(sqo || s.square.access_token_set) && toggle('square.enabled', 'Activado')}</div>
          {sqo ? <>
            <div className="connected-box"><span className="conn-dot" /><div><b>Conectado{sqo.business_name ? ' a ' + sqo.business_name : ''}</b><small>{sqo.merchant_id || ''} · {sqo.environment === 'production' ? 'producción' : 'sandbox'} · desde {fmtDate(sqo.connected_at)}</small></div></div>
            <label>Ubicación que cobra<select value={String(form['square.oauth_location_id'] ?? sqo.location_id)} onChange={(e) => setF('square.oauth_location_id', e.target.value)}>{sqo.locations.map((l) => <option key={l.id} value={l.id}>{l.name} · {l.currency}</option>)}</select></label>
            <div className="row-btns">{testBtn('square')}<button type="button" className="button-link delete" onClick={() => disconnect('square')}>Desconectar</button></div>
            <p className="muted small">El acceso se renueva solo. No hace falta configurar webhooks.</p>
          </> : <>
            {connectBtn('square', s.platform.square_ready)}
            <p className="muted small">{s.platform.square_ready ? 'Inicia sesión en Square, autoriza a Teducas y la ubicación se detectará sola.' : notReady}</p>
            <details className="manual" open={!s.platform.square_ready || s.square.access_token_set}><summary>{s.platform.square_ready ? 'Prefiero configurar con claves' : 'Configurar con claves'}</summary>
              <div className="form-stack manual-keys">
                <label>Entorno<select value={String(v('square.environment')) === 'production' ? 'production' : 'sandbox'} onChange={(e) => setF('square.environment', e.target.value)}><option value="sandbox">Sandbox (pruebas)</option><option value="production">Producción</option></select></label>
                <label>ID de ubicación (Location ID){text('square.location_id', 'L…')}</label>
                {secret('square', 'access_token', 'Token de acceso', 'EAAA…')}
                {secret('square', 'webhook_signature_key', 'Clave de firma del webhook', 'Clave de la suscripción de webhooks')}
                {webhook('square', <><code>payment.updated</code>. La URL debe coincidir exactamente con la registrada en Square.</>)}
              </div>
              {s.square.access_token_set && testBtn('square')}
            </details>
          </>}
        </section>
        <section className="card-box form-stack">
          <div className="box-head"><h3>General</h3></div>
          <label>Moneda por defecto de los cursos<select value={String(v('currency'))} onChange={(e) => setF('currency', e.target.value)}>{s.currencies.map((c) => <option key={c}>{c}</option>)}</select></label>
          {toggle('demo.enabled', 'Pasarela de prueba (simula pagos sin cobrar)')}
          <small>Útil para ensayar el flujo de compra. <b>Desactívala antes de abrir la tienda al público.</b></small>
        </section>
        <div className="pay-actions"><button className="button button-primary button-large">Guardar ajustes de pago</button></div>
      </form>
      {/* Solo en el servidor central Teducas Connect; las webs de clientes no necesitan configurar nada */}
      {!s.platform.via_hub && <details className="platform-help"><summary>Datos para configurar la plataforma Teducas (solo una vez, por el equipo técnico)</summary>
        <div className="form-stack">
          <p>Para activar los botones «Conectar», el servidor necesita las credenciales de plataforma de Teducas como variables de entorno:</p>
          <ul>
            <li><b>Stripe Connect:</b> <code>STRIPE_CONNECT_CLIENT_ID</code> (ca_…), <code>STRIPE_PLATFORM_SECRET_KEY</code>, <code>STRIPE_PLATFORM_WEBHOOK_SECRET</code>. {s.platform.stripe_ready ? '✓ configurado' : '✗ sin configurar'}</li>
            <li><b>Square OAuth:</b> <code>SQUARE_APP_ID</code>, <code>SQUARE_APP_SECRET</code>, <code>SQUARE_ENVIRONMENT</code> y <code>SQUARE_WEBHOOK_SIGNATURE_KEY</code>. {s.platform.square_ready ? '✓ configurado' : '✗ sin configurar'}</li>
          </ul>
          <label>URL de redirección para Stripe Connect<CopyField value={`${origin}/pagos/conectar/stripe/vuelta`} /></label>
          <label>URL de redirección para Square OAuth<CopyField value={`${origin}/pagos/conectar/square/vuelta`} /></label>
          <label>URL del webhook de plataforma (Stripe: eventos de cuentas conectadas · Square: webhook de la aplicación)<CopyField value={`${origin}/webhooks/stripe`} /></label>
        </div>
      </details>}
    </div>
  );
}
