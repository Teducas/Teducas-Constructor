'use client';
// Piezas interactivas del sitio público (se ejecutan en el navegador).
import { useEffect, useState } from 'react';

export function ThemeToggle() {
  const toggle = () => {
    const h = document.documentElement;
    const next = h.dataset.theme === 'light' ? 'dark' : 'light';
    h.dataset.theme = next;
    try { localStorage.setItem('teducas:theme', next); } catch { /* sin almacenamiento */ }
  };
  return (
    <button type="button" className="theme-toggle" aria-label="Cambiar entre modo claro y oscuro" title="Modo claro / oscuro" onClick={toggle}>
      <svg className="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      <svg className="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
    </button>
  );
}

export function NavToggle() {
  const [open, setOpen] = useState(false);
  return <button type="button" className="nav-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><span />Menú</button>;
}

// Formulario de comentarios con «Responder a…» (el envío lo procesa el servidor con POST)
export function CommentForm({ action, loggedAs, requireNameEmail }: { action: string; loggedAs: string | null; requireNameEmail: boolean }) {
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-reply]');
      if (!b) return;
      setReplyTo({ id: b.dataset.reply!, name: b.dataset.name || '' });
      setTimeout(() => document.getElementById('comment')?.focus(), 0);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  const req = requireNameEmail ? ' *' : '';
  return (
    <div id="respond">
      <h3 className="reply-title">{replyTo ? `Responder a ${replyTo.name} ` : 'Deja una respuesta '}
        {replyTo && <small><a href="#respond" onClick={(e) => { e.preventDefault(); setReplyTo(null); }}>Cancelar respuesta</a></small>}</h3>
      <form method="post" action={action} className="comment-form">
        {loggedAs ? <p className="logged-in-as">Conectado como <b>{loggedAs}</b>.</p>
          : <p className="comment-notes">Tu dirección de correo no será publicada.{requireNameEmail ? ' Los campos obligatorios están marcados con *' : ''}</p>}
        <p><label htmlFor="comment">Comentario *</label><textarea id="comment" name="comment" rows={6} required maxLength={65525} /></p>
        {!loggedAs && (
          <div className="form-row">
            <p><label htmlFor="author">Nombre{req}</label><input id="author" name="author" required={requireNameEmail} maxLength={245} /></p>
            <p><label htmlFor="email">Correo electrónico{req}</label><input id="email" name="email" type="email" required={requireNameEmail} maxLength={100} /></p>
            <p><label htmlFor="url">Web</label><input id="url" name="url" type="url" maxLength={200} /></p>
          </div>
        )}
        <p className="hp" aria-hidden="true"><label>No rellenar <input name="website_hp" tabIndex={-1} autoComplete="off" /></label></p>
        <input type="hidden" name="parent" value={replyTo?.id || '0'} />
        <p><button type="submit" className="btn">Publicar el comentario</button></p>
      </form>
    </div>
  );
}
