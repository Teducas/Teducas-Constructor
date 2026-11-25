'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ErrorNotice, initial, Loading, Modal, qs, useApi, useDocumentTitle, useMe, useToast } from './lib';

type U = { id: number; login: string; email: string; display_name: string; role: string; role_label: string; post_count: number; bio?: string };
type Role = { key: string; label: string };

export function Users({ q }: { q: Record<string, string | undefined> }) {
  useDocumentTitle('Equipo');
  const { me } = useMe();
  const router = useRouter();
  const { toast, error } = useToast();
  const users = useApi<U[]>('/api/users');
  const roles = useApi<Role[]>('/api/roles');
  const [search, setSearch] = useState(q.search || '');
  const [del, setDel] = useState<{ u: U; reassign: number } | null>(null);

  const err = users.error || roles.error;
  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!users.data || !roles.data) return <div className="wrap"><Loading /></div>;
  const all = users.data;
  let list = q.role ? all.filter((u) => u.role === q.role) : all;
  if (q.search) { const s = q.search.toLowerCase(); list = list.filter((u) => [u.login, u.email, u.display_name].some((x) => String(x).toLowerCase().includes(s))); }
  const counts: Record<string, number> = {}; all.forEach((u) => (counts[u.role] = (counts[u.role] || 0) + 1));

  const confirmDelete = async () => {
    if (!del) return;
    try { await api('DELETE', `/api/users/${del.u.id}?reassign=${del.reassign}`); setDel(null); toast('Usuario borrado.'); users.reload(); } catch (e) { error(e); }
  };

  return (
    <div className="wrap">
      <div className="page-head"><h1>Equipo</h1><Link className="page-title-action" href="/admin/users/new">Invitar miembro</Link></div>
      <div className="list-head">
        <ul className="subsubsub"><li><Link href="/admin/users" className={!q.role ? 'current' : undefined}>Todos <span className="count">({all.length})</span></Link></li>
          {roles.data.filter((r) => counts[r.key]).map((r) => <li key={r.key}><Link href={qs('/admin/users', { role: r.key })} className={q.role === r.key ? 'current' : undefined}>{r.label} <span className="count">({counts[r.key]})</span></Link></li>)}</ul>
        <form className="search-box" onSubmit={(e) => { e.preventDefault(); router.push(qs('/admin/users', { ...q, search: search.trim() })); }}>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar usuarios" /><button className="button">Buscar usuarios</button>
        </form>
      </div>
      <table className="list-table">
        <thead><tr><th className="column-primary">Nombre de usuario</th><th>Nombre</th><th>Correo electrónico</th><th>Perfil</th><th className="num">Publicaciones</th></tr></thead>
        <tbody>
          {list.length === 0 && <tr className="no-items"><td colSpan={5}>No se han encontrado usuarios.</td></tr>}
          {list.map((u) => {
            const editHref = u.id === me.id ? '/admin/profile' : `/admin/users/${u.id}`;
            return (
              <tr key={u.id}>
                <td className="column-primary"><div className="user-cell"><span className="avatar">{initial(u.display_name || u.login)}</span><div>
                  <strong><Link href={editHref}>{u.login}</Link></strong>{u.id === me.id && <> <span className="post-state">(tú)</span></>}
                  <div className="row-actions"><Link href={editHref}>Editar</Link>{u.id !== me.id && <> | <a href="#" className="delete" onClick={(e) => { e.preventDefault(); setDel({ u, reassign: me.id }); }}>Borrar</a></>} | <a href={`/author/${u.login}`} target="_blank" rel="noopener">Ver</a></div>
                </div></div></td>
                <td>{u.display_name}</td><td><a href={`mailto:${u.email}`}>{u.email}</a></td><td>{u.role_label}</td>
                <td className="num"><Link href={qs('/admin/posts', { author: u.id })}>{u.post_count}</Link></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {del && (
        <Modal title="Borrar usuario" onClose={() => setDel(null)} footer={<><button className="button" onClick={() => setDel(null)}>Cancelar</button><button className="button button-danger" onClick={confirmDelete}>Confirmar borrado</button></>}>
          <p>Vas a borrar al usuario <b>{del.u.login}</b>.</p>
          {del.u.post_count ? <><p>¿Qué hacemos con el contenido de este usuario?</p>
            <label>Atribuir todo el contenido a:<select value={del.reassign} onChange={(e) => setDel({ ...del, reassign: Number(e.target.value) })}>
              {all.filter((o) => o.id !== del.u.id).map((o) => <option key={o.id} value={o.id}>{o.display_name || o.login}</option>)}
            </select></label></> : <p>Este usuario no tiene contenido.</p>}
        </Modal>
      )}
    </div>
  );
}

function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+';
  const a = new Uint32Array(20); crypto.getRandomValues(a);
  return [...a].map((n) => chars[n % chars.length]).join('');
}
function pwStrength(pw: string): [string, string] {
  if (!pw) return ['', ''];
  let s = 0;
  if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s <= 1 ? ['Muy débil', 'bad'] : s === 2 ? ['Débil', 'bad'] : s === 3 ? ['Media', 'mid'] : ['Fuerte', 'good'];
}

// id: 'new' (invitar), 'me' (perfil) o el número de usuario
export function UserForm({ id }: { id: 'new' | 'me' | number }) {
  const { me, setMe, can } = useMe();
  const router = useRouter();
  const { toast, error } = useToast();
  const isNew = id === 'new'; const isMe = id === 'me' || id === me.id;
  useDocumentTitle(isNew ? 'Invitar miembro' : isMe ? 'Perfil' : 'Editar usuario');
  const meData = useApi<U>(isMe ? '/api/me' : null);
  const all = useApi<U[]>(!isNew && !isMe ? '/api/users' : null);
  const roles = useApi<Role[]>(can('manage_users') ? '/api/roles' : null);
  const u = isMe ? meData.data : isNew ? null : all.data?.find((x) => x.id === id) || null;
  const [f, setF] = useState({ login: '', role: 'subscriber', display_name: '', email: '', bio: '' });
  const [pw, setPw] = useState('');
  const [pwOpen, setPwOpen] = useState(isNew);
  const [pwShown, setPwShown] = useState(true);
  useEffect(() => { if (isNew) setPw(genPassword()); }, [isNew]);
  useEffect(() => { if (u) setF({ login: u.login, role: u.role || 'subscriber', display_name: u.display_name || '', email: u.email || '', bio: u.bio || '' }); }, [u]);

  const err = meData.error || all.error || roles.error || (!isNew && !isMe && all.data && !u ? 'Usuario no encontrado.' : null);
  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!isNew && !u) return <div className="wrap"><Loading /></div>;
  const roleList = roles.data || [];
  const [strength, cls] = pwStrength(pw);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: Record<string, string> = { display_name: f.display_name, email: f.email };
    if (isNew) { body.login = f.login; body.role = f.role; } else { body.bio = f.bio; if (!isMe) body.role = f.role; }
    if (pw) body.password = pw;
    try {
      if (isNew) { const r = await api<U>('POST', '/api/users', body); toast(<>Usuario <b>{r.login}</b> creado.</>); router.push('/admin/users'); }
      else if (isMe) { const r = await api<U>('PUT', '/api/me', body); setMe({ ...me, display_name: r.display_name }); toast('Perfil actualizado.'); setPw(''); setPwOpen(false); meData.reload(); }
      else { await api('PUT', '/api/users/' + id, body); toast('Usuario actualizado.'); setPw(''); setPwOpen(false); all.reload(); }
    } catch (e2) { error(e2); }
  };
  const roleSelect = (disabled = false) => (
    <select id="f-role" value={f.role} disabled={disabled} onChange={(e) => setF({ ...f, role: e.target.value })}>{roleList.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
  );

  return (
    <div className="wrap">
      <div className="page-head"><h1>{isNew ? 'Invitar miembro' : isMe ? 'Perfil' : 'Editar usuario ' + u!.login}</h1>{!isNew && !isMe && <Link className="page-title-action" href="/admin/users/new">Invitar miembro</Link>}</div>
      {isNew && <p className="description">Crea un nuevo usuario y añádelo a este sitio.</p>}
      <form className="form-table" autoComplete="off" onSubmit={submit}>
        <h2>Nombre</h2>
        <div className="row"><label htmlFor="f-login">Nombre de usuario {isNew && <span className="req">(obligatorio)</span>}</label><div>
          <input id="f-login" value={f.login} required={isNew} disabled={!isNew} onChange={(e) => setF({ ...f, login: e.target.value })} />{!isNew && <p className="description">El nombre de usuario no se puede cambiar.</p>}</div></div>
        {((!isNew && !isMe) || (isMe && can('manage_users'))) && <div className="row"><label htmlFor="f-role">Perfil</label><div>{roleSelect(isMe)}</div></div>}
        <div className="row"><label htmlFor="f-name">Nombre visible públicamente</label><div><input id="f-name" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></div></div>
        <h2>Información de contacto</h2>
        <div className="row"><label htmlFor="f-email">Correo electrónico {!isNew && <span className="req">(obligatorio)</span>}</label><div><input id="f-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div></div>
        {!isNew && <><h2>Acerca de{isMe ? ' ti' : 'l usuario'}</h2>
          <div className="row"><label htmlFor="f-bio">Información biográfica</label><div><textarea id="f-bio" rows={5} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /><p className="description">Comparte un poco de información biográfica para el perfil. Puede mostrarse públicamente en tus publicaciones.</p></div></div></>}
        {isNew && <div className="row"><label htmlFor="f-role">Perfil</label><div>{roleSelect()}</div></div>}
        <h2>Gestión de la cuenta</h2>
        <div className="row"><label htmlFor="f-pass">{isNew ? <>Contraseña <span className="req">(obligatorio)</span></> : 'Nueva contraseña'}</label><div>
          <div className={`pw-wrap${pwOpen ? '' : ' collapsed'}`}>
            {!pwOpen && <button type="button" className="button" onClick={() => { setPwOpen(true); setPw(genPassword()); setPwShown(true); }}>Establecer nueva contraseña</button>}
            <div className="pw-fields"><div className="pw-row">
              <input id="f-pass" type={pwShown ? 'text' : 'password'} autoComplete="new-password" value={pw} required={isNew} onChange={(e) => setPw(e.target.value)} />
              <button type="button" className="button" onClick={() => setPwShown(!pwShown)}>{pwShown ? 'Ocultar' : 'Mostrar'}</button>
              <button type="button" className="button" onClick={() => { setPw(genPassword()); setPwShown(true); }}>Generar</button>
            </div><span className={`pw-meter ${cls}`}>{strength}</span></div>
          </div></div></div>
        <p className="submit"><button className="button button-primary">{isNew ? 'Invitar miembro' : isMe ? 'Actualizar perfil' : 'Actualizar usuario'}</button></p>
      </form>
    </div>
  );
}
