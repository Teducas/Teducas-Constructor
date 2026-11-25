'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ErrorNotice, Loading, useApi, useDocumentTitle, useMe, useToast } from './lib';

export type Section = 'general' | 'reading' | 'discussion';
type Opts = {
  blogname: string; blogdescription: string; show_on_front: string; page_on_front: number; page_for_posts: number; posts_per_page: number;
  default_comment_status: string; require_name_email: boolean; comment_moderation: boolean;
};
const T: Record<Section, string> = { general: 'Configuración general', reading: 'Ajustes de lectura', discussion: 'Ajustes de comentarios' };

export function Settings({ section }: { section: Section }) {
  useDocumentTitle(T[section]);
  const { me, setMe } = useMe();
  const { toast, error } = useToast();
  const opts = useApi<Opts>('/api/options');
  const pages = useApi<{ items: { id: number; title: string }[] }>(section === 'reading' ? '/api/posts?type=page&status=publish&per_page=100' : null);
  const [o, setO] = useState<Opts | null>(null);
  const [origin, setOrigin] = useState('');
  useEffect(() => { if (opts.data) setO(opts.data); }, [opts.data]);
  useEffect(() => setOrigin(location.origin), []);

  const err = opts.error || pages.error;
  if (err) return <div className="wrap"><ErrorNotice message={err} /></div>;
  if (!o || (section === 'reading' && !pages.data)) return <div className="wrap"><Loading /></div>;
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO({ ...o, [k]: v });
  const pageSelect = (k: 'page_on_front' | 'page_for_posts') => (
    <select value={Number(o[k]) || 0} onChange={(e) => set(k, Number(e.target.value))}>
      <option value={0}>— Elegir —</option>{pages.data!.items.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
    </select>
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let data: Partial<Opts>;
    if (section === 'general') data = { blogname: o.blogname, blogdescription: o.blogdescription };
    else if (section === 'reading') {
      data = { show_on_front: o.show_on_front, page_on_front: Number(o.page_on_front) || 0, page_for_posts: Number(o.page_for_posts) || 0, posts_per_page: Number(o.posts_per_page) };
      if (data.show_on_front === 'page' && !data.page_on_front) return toast('Elige qué página usar como portada.', 'error');
      if (data.page_on_front && data.page_on_front === data.page_for_posts) return toast('La página de inicio y la de publicaciones no pueden ser la misma.', 'error');
    } else data = { default_comment_status: o.default_comment_status, require_name_email: !!o.require_name_email, comment_moderation: !!o.comment_moderation };
    try {
      const r = await api<Opts>('PUT', '/api/options', data);
      if (section === 'general') setMe({ ...me, site: { ...me.site, name: r.blogname } });
      if (section === 'discussion') setMe({ ...me, site: { ...me.site, default_comment_status: r.default_comment_status } });
      toast('Ajustes guardados.');
    } catch (e2) { error(e2); }
  };

  return (
    <div className="wrap">
      <div className="page-head"><h1>{T[section]}</h1></div>
      <form className="form-table" onSubmit={submit}>
        {section === 'general' && <>
          <div className="row"><label htmlFor="s1">Título del sitio</label><div><input id="s1" value={o.blogname} onChange={(e) => set('blogname', e.target.value)} /></div></div>
          <div className="row"><label htmlFor="s2">Descripción corta</label><div><input id="s2" value={o.blogdescription} onChange={(e) => set('blogdescription', e.target.value)} /><p className="description">En pocas palabras, explica de qué va este sitio.</p></div></div>
          <div className="row"><label>Dirección del sitio (URL)</label><div><code>{origin}</code></div></div>
        </>}
        {section === 'reading' && <>
          <div className="row"><span className="lbl">Tu página de inicio muestra</span><div><fieldset>
            <label className="radio"><input type="radio" name="show_on_front" checked={o.show_on_front !== 'page'} onChange={() => set('show_on_front', 'posts')} /> Tus últimas publicaciones</label>
            <label className="radio"><input type="radio" name="show_on_front" checked={o.show_on_front === 'page'} onChange={() => set('show_on_front', 'page')} /> Una <Link href="/admin/pages">página estática</Link> (elige abajo)</label>
            <div className="indent"><label>Página de inicio: {pageSelect('page_on_front')}</label><label>Página de publicaciones: {pageSelect('page_for_posts')}</label></div>
          </fieldset></div></div>
          <div className="row"><label htmlFor="s3">Número máximo de publicaciones a mostrar en el sitio</label><div><input id="s3" className="small" type="number" min={1} max={100} value={o.posts_per_page} onChange={(e) => set('posts_per_page', Number(e.target.value))} /> publicaciones</div></div>
        </>}
        {section === 'discussion' && <>
          <div className="row"><span className="lbl">Ajustes por defecto de las publicaciones</span><div><label className="check"><input type="checkbox" checked={o.default_comment_status === 'open'} onChange={(e) => set('default_comment_status', e.target.checked ? 'open' : 'closed')} /> Permitir que se publiquen comentarios en las nuevas publicaciones</label><p className="description">Puedes cambiarlo individualmente en cada publicación.</p></div></div>
          <div className="row"><span className="lbl">Otros ajustes de comentarios</span><div><label className="check"><input type="checkbox" checked={!!o.require_name_email} onChange={(e) => set('require_name_email', e.target.checked)} /> El autor del comentario debe rellenar el nombre y el correo electrónico</label></div></div>
          <div className="row"><span className="lbl">Para que un comentario aparezca</span><div><label className="check"><input type="checkbox" checked={!!o.comment_moderation} onChange={(e) => set('comment_moderation', e.target.checked)} /> El comentario debe aprobarse manualmente siempre</label>
            <p className="description">Si está desactivado, el autor del comentario debe tener un comentario previamente aprobado (los nuevos comentaristas siempre pasan por moderación).</p></div></div>
        </>}
        <p className="submit"><button className="button button-primary">Guardar cambios</button></p>
      </form>
    </div>
  );
}
