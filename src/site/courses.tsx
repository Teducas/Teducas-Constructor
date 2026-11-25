// Vistas de cursos y del área del alumno
import type { ReactNode } from 'react';
import { can, formatDate, type User } from '@/server/core';
import {
  canManage, doneLessonIds, fmtDuration, isDone, isEnrolled, LEVELS, mediaUrl, money, progress, providers, videoEmbed, view,
  type Course, type Lesson, type Order,
} from '@/server/courses';

const Html = ({ html, className }: { html: string; className?: string }) => <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;

function Progress({ pct, small = false, label = 'Progreso' }: { pct: number; small?: boolean; label?: string }) {
  return <div className={`cx-progress${small ? ' small' : ''}`}><div><span>{label}</span><b>{pct}%</b></div><i style={{ width: `${pct}%` }} /></div>;
}

export function CourseCard({ c, children }: { c: Course; children?: ReactNode }) {
  const o = view(c);
  return (
    <a className="cx-card" href={o.link}>
      <div className="cx-card-img"><img src={o.cover_url || '/assets/placeholder.svg'} alt="" loading="lazy" />{c.level && <span className="cx-level">{LEVELS[c.level]}</span>}</div>
      <div className="cx-card-body">
        <h3>{c.title}</h3>{c.subtitle && <p>{c.subtitle}</p>}
        <div className="cx-card-foot"><span>{o.lessons} {o.lessons === 1 ? 'lección' : 'lecciones'}{o.minutes ? ' · ' + fmtDuration(o.minutes) : ''}</span><b>{o.price_label}</b></div>
        {children}
      </div>
    </a>
  );
}

export function Catalog({ list }: { list: Course[] }) {
  return (
    <>
      <section className="cx-hero"><div className="wrap"><p className="kicker">Catálogo</p><h1>Cursos</h1><p className="cx-lead">Aprende a tu ritmo con clases prácticas, desde cualquier dispositivo.</p></div></section>
      <div className="wrap cx-wrap">{list.length ? <div className="cx-grid">{list.map((c) => <CourseCard key={c.id} c={c} />)}</div> : <div className="no-results"><p>Muy pronto publicaremos nuestros primeros cursos.</p></div>}</div>
    </>
  );
}

function Curriculum({ c, user, lessons, currentId = 0, compact = false }: { c: Course; user: User | null; lessons: Lesson[]; currentId?: number; compact?: boolean }) {
  const done = user ? doneLessonIds(user.id) : new Set<number>();
  const access = canManage(user) || isEnrolled(user, c.id);
  if (!lessons.length) return <ol className={`cx-lessons${compact ? ' compact' : ''}`}><li className="cx-empty">Este curso todavía no tiene lecciones.</li></ol>;
  return (
    <ol className={`cx-lessons${compact ? ' compact' : ''}`}>
      {lessons.map((l, i) => {
        const open = access || !!l.is_preview;
        const inner = (
          <>
            {done.has(l.id) ? <span className="cx-state done" title="Completada">✓</span> : open ? <span className="cx-state">{i + 1}</span> : <span className="cx-state locked" title="Bloqueada">🔒</span>}
            <span className="cx-l-title">{l.title}</span>
            {!!l.is_preview && !access && <span className="cx-badge">Vista previa</span>}
            {l.duration_min > 0 && <span className="cx-l-dur">{fmtDuration(l.duration_min)}</span>}
          </>
        );
        return <li key={l.id} className={`${l.id === currentId ? 'current' : ''}${open ? '' : ' locked'}`}>{open ? <a href={`/cursos/${c.slug}/leccion/${l.id}`}>{inner}</a> : <div>{inner}</div>}</li>;
      })}
    </ol>
  );
}

const LBL: Record<string, string> = { stripe: 'Pagar con tarjeta', square: 'Pagar con Square', demo: 'Pago de prueba (sin cargo)' };
function BuyBox({ c, user, lessons }: { c: Course; user: User | null; lessons: Lesson[] }) {
  const enrolled = isEnrolled(user, c.id);
  const back = encodeURIComponent('/cursos/' + c.slug);
  if (enrolled || canManage(user)) {
    const pr = user ? progress(user.id, c.id) : { pct: 0 };
    const done = user ? doneLessonIds(user.id) : new Set<number>();
    const next = lessons.find((l) => !done.has(l.id)) || lessons[0];
    return (
      <>
        <Progress pct={pr.pct} label="Tu progreso" />
        {next ? <a className="btn cx-full" href={`/cursos/${c.slug}/leccion/${next.id}`}>{pr.pct ? 'Continuar el curso' : 'Empezar el curso'}</a> : <p className="muted">Aún no hay lecciones.</p>}
        {!enrolled && <p className="cx-note">Ves el contenido completo porque gestionas los cursos.</p>}
      </>
    );
  }
  const signUp = (label: string) => (
    <><a className="btn cx-full" href={`/registro?redirect=${back}`}>{label}</a><p className="cx-note">¿Ya tienes cuenta? <a href={`/login?redirect_to=${back}`}>Accede</a></p></>
  );
  if (!c.price_cents) return user ? <form method="post" action={`/cursos/${c.slug}/comprar`}><button className="btn cx-full" name="provider" value="free">Inscribirme gratis</button></form> : signUp('Crear cuenta e inscribirme');
  const list = providers();
  if (!list.length) return <p className="cx-note">Las compras no están disponibles en este momento.</p>;
  if (!user) return signUp('Crear cuenta y comprar');
  const real = list.filter((p) => p !== 'demo').map((p) => (p === 'stripe' ? 'Stripe' : 'Square')).join(' o ');
  return (
    <>
      <form method="post" action={`/cursos/${c.slug}/comprar`} className="cx-pay">
        {list.map((p, i) => <button key={p} className={`btn cx-full${i ? ' secondary' : ''}`} name="provider" value={p}>{LBL[p]}</button>)}
      </form>
      <p className="cx-secure">🔒 Pago cifrado y procesado por {real || 'la pasarela de pruebas'}. No guardamos los datos de tu tarjeta.</p>
    </>
  );
}

export function CourseDetail({ c, user, lessons, flash }: { c: Course; user: User | null; lessons: Lesson[]; flash?: string }) {
  const o = view(c);
  const previews = lessons.filter((l) => l.is_preview).length;
  return (
    <>
      {flash && <div className="cx-flash">{flash}</div>}
      <section className="cx-detail-hero"><div className="wrap cx-detail-grid">
        <div className="cx-detail-info">
          <a className="cx-back" href="/cursos">← Todos los cursos</a>
          {c.level && <p className="kicker">{LEVELS[c.level]}</p>}
          <h1>{c.title}</h1>{c.subtitle && <p className="cx-lead">{c.subtitle}</p>}
          <ul className="cx-facts">
            <li>📚 {o.lessons} {o.lessons === 1 ? 'lección' : 'lecciones'}</li>
            {o.minutes > 0 && <li>⏱️ {fmtDuration(o.minutes)}</li>}
            {previews > 0 && <li>👀 {previews} de vista previa gratis</li>}
            <li>♾️ Acceso de por vida</li>
          </ul>
        </div>
        <aside className="cx-buy"><img src={o.cover_url || '/assets/placeholder.svg'} alt="" />
          <div className="cx-buy-body"><div className="cx-price">{o.price_label}</div><BuyBox c={c} user={user} lessons={lessons} /></div></aside>
      </div></section>
      <div className="wrap cx-body">
        <Html className="cx-desc entry-content" html={c.description || '<p>Pronto añadiremos la descripción de este curso.</p>'} />
        <section className="cx-curriculum"><h2>Contenido del curso</h2><Curriculum c={c} user={user} lessons={lessons} /></section>
      </div>
    </>
  );
}

export function LessonView({ c, l, user, lessons }: { c: Course; l: Lesson; user: User | null; lessons: Lesson[] }) {
  const i = lessons.findIndex((x) => x.id === l.id);
  const prev = lessons[i - 1]; const next = lessons[i + 1];
  const enrolled = isEnrolled(user, c.id);
  const done = !!user && isDone(user.id, l.id);
  const video = videoEmbed(l.video_url);
  const att = mediaUrl(l.attachment_media);
  const pr = user ? progress(user.id, c.id) : null;
  return (
    <div className="cx-player-layout">
      <article className="cx-player">
        {video && <Html className="cx-video" html={video} />}
        <header className="cx-lesson-head"><p className="kicker">Lección {i + 1} de {lessons.length}{l.duration_min ? ' · ' + fmtDuration(l.duration_min) : ''}</p><h1>{l.title}</h1></header>
        <Html className="entry-content" html={l.content || ''} />
        {att && <p><a className="cx-attach" href={att} download>📎 Descargar material de la lección</a></p>}
        {!enrolled && !!l.is_preview && !canManage(user) && (
          <div className="cx-upsell"><b>¿Te gusta esta clase?</b> <span>Accede al curso completo por {money(c.price_cents, c.currency)}.</span><a className="btn" href={`/cursos/${c.slug}`}>Ver el curso</a></div>
        )}
        <nav className="cx-lesson-nav">
          {prev ? <a className="cx-nav-btn" href={`/cursos/${c.slug}/leccion/${prev.id}`}>← Anterior</a> : <span />}
          {enrolled ? <form method="post" action={`/cursos/${c.slug}/leccion/${l.id}/completar`}><button className={`btn${done ? ' secondary' : ''}`} name="done" value={done ? '0' : '1'}>{done ? '✓ Completada' : 'Marcar como completada'}</button></form> : <span />}
          {next ? <a className="cx-nav-btn" href={`/cursos/${c.slug}/leccion/${next.id}`}>Siguiente →</a> : <span />}
        </nav>
      </article>
      <aside className="cx-outline">
        <a className="cx-outline-title" href={`/cursos/${c.slug}`}>{c.title}</a>
        {pr && enrolled && <Progress pct={pr.pct} small />}
        <Curriculum c={c} user={user} lessons={lessons} currentId={l.id} compact />
      </aside>
    </div>
  );
}

const ST: Record<string, string> = { paid: 'Pagado', pending: 'Pendiente', failed: 'Fallido', refunded: 'Reembolsado' };
const METHOD: Record<string, string> = { stripe: 'Tarjeta (Stripe)', square: 'Square', demo: 'Prueba', free: 'Gratis' };
export function Account({ user, courses, orders }: { user: User; courses: Course[]; orders: Order[] }) {
  return (
    <>
      <section className="cx-hero small"><div className="wrap"><p className="kicker">Mi cuenta</p><h1>Hola, {user.display_name || user.login}</h1><p className="cx-lead">Aquí tienes tus cursos y tus compras.</p></div></section>
      <div className="wrap cx-wrap">
        <h2 className="cx-h2">Mis cursos</h2>
        {courses.length
          ? <div className="cx-grid">{courses.map((c) => <CourseCard key={c.id} c={c}><Progress pct={progress(user.id, c.id).pct} small /></CourseCard>)}</div>
          : <div className="no-results"><p>Todavía no estás inscrito en ningún curso.</p><a className="btn" href="/cursos">Explorar cursos</a></div>}
        {orders.length > 0 && (
          <>
            <h2 className="cx-h2">Mis compras</h2>
            <div className="cx-table-wrap"><table className="cx-table">
              <thead><tr><th>Fecha</th><th>Curso</th><th>Importe</th><th>Método</th><th>Estado</th></tr></thead>
              <tbody>{orders.map((o) => (
                <tr key={o.id}><td>{formatDate(o.created)}</td><td>{o.course_title}</td><td>{money(o.amount_cents, o.currency)}</td><td>{METHOD[o.provider] || o.provider}</td><td><span className={`cx-st ${o.status}`}>{ST[o.status] || o.status}</span></td></tr>
              ))}</tbody>
            </table></div>
          </>
        )}
        <div className="cx-account-actions">
          {can(user, 'edit_posts') ? <a className="btn secondary" href="/admin">Ir al panel</a> : <a className="btn secondary" href="/admin#/profile">Editar mi perfil</a>}
          <form method="post" action="/logout"><button className="btn secondary">Cerrar sesión</button></form>
        </div>
      </div>
    </>
  );
}

export function RegisterForm({ blogname, redirectTo }: { blogname: string; redirectTo: string }) {
  return (
    <section className="cx-auth"><div className="cx-auth-card">
      <p className="kicker">Únete a {blogname}</p><h1>Crea tu cuenta</h1><p className="cx-lead">Accede a tus cursos desde cualquier dispositivo.</p>
      <form method="post" action="/registro" className="comment-form cx-form" noValidate>
        <p><label htmlFor="r-name">Nombre</label><input id="r-name" name="name" required maxLength={80} autoComplete="name" /></p>
        <p><label htmlFor="r-email">Correo electrónico</label><input id="r-email" name="email" type="email" required maxLength={120} autoComplete="email" /></p>
        <p><label htmlFor="r-pass">Contraseña</label><input id="r-pass" name="password" type="password" required minLength={8} autoComplete="new-password" aria-describedby="r-pass-hint" /><small id="r-pass-hint">Mínimo 8 caracteres.</small></p>
        <p className="hp" aria-hidden="true"><label>No rellenar <input name="website_hp" tabIndex={-1} autoComplete="off" /></label></p>
        <input type="hidden" name="redirect" value={redirectTo} />
        <p><button className="btn cx-full" type="submit">Crear mi cuenta</button></p>
        <p className="cx-note">¿Ya tienes cuenta? <a href={`/login?redirect_to=${encodeURIComponent(redirectTo)}`}>Accede</a></p>
      </form>
    </div></section>
  );
}

export function Message({ children }: { children: ReactNode }) {
  return <section className="cx-auth"><div className="cx-auth-card cx-center">{children}</div></section>;
}
