// Publicaciones: tarjetas, listados, paginación, entrada individual y comentarios.
import { formatDate, type Options, type User } from '@/server/core';
import {
  approvedCount, builderMeta, canEditPost, comments as loadComments, excerpt, listPosts, mediaUrl, neighbours, permalink, termsOf, userById,
  type Comment, type ListQuery, type Post,
} from '@/server/site';
import { CommentForm } from './client';
import { SearchForm } from './Shell';

const Html = ({ html, className, as: Tag = 'div' }: { html: string; className?: string; as?: 'div' | 'section' }) =>
  <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />;

function EntryMeta({ p }: { p: Post }) {
  const author = userById(p.author_id);
  const n = approvedCount(p.id);
  return (
    <div className="entry-meta">
      <time dateTime={p.published_at}>{formatDate(p.published_at)}</time>
      {author && <> · por <a href={`/author/${author.login}`}>{author.display_name || author.login}</a></>}
      {(p.comment_status === 'open' || n > 0) && <> · <a href={`${permalink(p)}#comments`}>{n === 0 ? 'Sin comentarios' : n === 1 ? '1 comentario' : `${n} comentarios`}</a></>}
    </div>
  );
}
function CatLinks({ p }: { p: Post }) {
  const cats = termsOf(p.id, 'category');
  return cats.length ? <div className="entry-cats">{cats.map((c) => <a key={c.id} href={`/category/${c.slug}`}>{c.name}</a>)}</div> : null;
}
function PostCard({ p }: { p: Post }) {
  const img = mediaUrl(p.featured_media);
  return (
    <article className={`card${p.sticky ? ' sticky' : ''}`}>
      {img && <a className="card-thumb" href={permalink(p)}><img src={img} alt="" loading="lazy" /></a>}
      <div className="card-body">
        <CatLinks p={p} />
        <h2 className="entry-title"><a href={permalink(p)}>{p.title || '(sin título)'}</a></h2>
        <EntryMeta p={p} />
        <p className="entry-summary">{excerpt(p)}</p>
        <a className="more-link" href={permalink(p)}>Seguir leyendo <span aria-hidden="true">→</span></a>
      </div>
    </article>
  );
}
function Pagination({ page, pages, base, query = '' }: { page: number; pages: number; base: string; query?: string }) {
  if (pages <= 1) return null;
  const href = (n: number) => (n === 1 ? base || '/' : `${base.replace(/\/$/, '')}/page/${n}`) + query;
  return (
    <nav className="pagination" aria-label="Paginación">
      {page > 1 && <a href={href(page - 1)}>← Anteriores</a>}
      {Array.from({ length: pages }, (_, i) => i + 1).map((i) => (i === page ? <span key={i} className="current">{i}</span> : <a key={i} href={href(i)}>{i}</a>))}
      {page < pages && <a href={href(page + 1)}>Siguientes →</a>}
    </nav>
  );
}

// Devuelve null si la página pedida no existe (para responder 404)
export function PostList({ opts, query, heading, description, base = '/', urlQuery = '', search }: {
  opts: Options; query: ListQuery; heading?: React.ReactNode; description?: string; base?: string; urlQuery?: string; search?: string;
}) {
  const page = query.page || 1;
  const { posts, pages } = listPosts(opts, query);
  if (page > 1 && !posts.length) return null;
  return (
    <>
      {heading && <header className="archive-header"><h1 className="archive-title">{heading}</h1>{description && <div className="archive-description">{description}</div>}</header>}
      {posts.length ? (
        <>
          <div className="post-grid">{posts.map((p) => <PostCard key={p.id} p={p} />)}</div>
          <Pagination page={page} pages={pages} base={base} query={urlQuery} />
        </>
      ) : (
        <div className="no-results">
          <p>{search !== undefined ? 'Lo sentimos, nada coincide con tus términos de búsqueda. Prueba con otras palabras.' : 'Todavía no hay nada publicado aquí.'}</p>
          <SearchForm q={search || ''} />
        </div>
      )}
    </>
  );
}

function CommentItem({ c, byParent, depth, open }: { c: Comment; byParent: Record<number, Comment[]>; depth: number; open: boolean }) {
  const kids = byParent[c.id] || [];
  const paragraphs = String(c.content || '').trim().split(/\n{2,}/);
  return (
    <li className="comment" id={`comment-${c.id}`}>
      <article>
        <header className="comment-meta"><span className="avatar" aria-hidden="true">{(c.author_name || '?').trim().charAt(0).toUpperCase()}</span>
          <b>{c.author_url ? <a href={c.author_url} rel="nofollow ugc">{c.author_name}</a> : c.author_name}</b>
          <a className="comment-date" href={`#comment-${c.id}`}>{formatDate(c.created)}</a></header>
        {c.pending && <p className="moderation">Tu comentario está esperando moderación.</p>}
        <div className="comment-content">{paragraphs.map((para, i) => <p key={i}>{para.split('\n').map((line, j) => <span key={j}>{j > 0 && <br />}{line}</span>)}</p>)}</div>
        {open && depth < 3 && !c.pending && <button className="reply-link" type="button" data-reply={c.id} data-name={c.author_name}>Responder</button>}
      </article>
      {kids.length > 0 && <ol className="children">{kids.map((k) => <CommentItem key={k.id} c={k} byParent={byParent} depth={depth + 1} open={open} />)}</ol>}
    </li>
  );
}
function Comments({ p, user, opts, unapproved }: { p: Post; user: User | null; opts: Options; unapproved: number }) {
  const list = loadComments(p.id, unapproved);
  const byParent: Record<number, Comment[]> = {};
  for (const c of list) (byParent[c.parent_id] ||= []).push(c);
  const open = p.comment_status === 'open';
  const count = list.filter((c) => !c.pending).length;
  if (!open && !count) return null;
  return (
    <section className="comments-area" id="comments">
      {count > 0 && <h2 className="comments-title">{count === 1 ? 'Un comentario' : `${count} comentarios`} en «{p.title}»</h2>}
      {(byParent[0] || []).length > 0 && <ol className="comment-list">{byParent[0].map((c) => <CommentItem key={c.id} c={c} byParent={byParent} depth={1} open={open} />)}</ol>}
      {open ? <CommentForm action={`${permalink(p)}/comment`} loggedAs={user ? user.display_name || user.login : null} requireNameEmail={!!opts.require_name_email} />
        : <p className="no-comments">Los comentarios están cerrados.</p>}
    </section>
  );
}

// Publicación o página individual (incluidas las del constructor visual)
export function SingleView({ p, user, opts, unapproved = 0 }: { p: Post; user: User | null; opts: Options; unapproved?: number }) {
  if (p.builder) {
    const meta = builderMeta(p);
    return (
      <>
        {meta.showTitle && <header className="tb-page-head"><div className="tb-container"><h1 className="tb-page-title">{p.title}</h1></div></header>}
        <Html className="tb-page" html={p.content} />
      </>
    );
  }
  const isPost = p.type === 'post';
  const img = mediaUrl(p.featured_media);
  const tags = isPost ? termsOf(p.id, 'post_tag') : [];
  const author = isPost ? userById(p.author_id) : null;
  const { prev, next } = isPost ? neighbours(p) : { prev: undefined, next: undefined };
  return (
    <>
      <article className={`entry single ${p.type}`}>
        <header className="entry-header">{isPost && <CatLinks p={p} />}<h1 className="entry-title">{p.title || '(sin título)'}</h1>{isPost && <EntryMeta p={p} />}</header>
        {img && <figure className="featured"><img src={img} alt="" /></figure>}
        <Html className="entry-content" html={p.content} />
        {tags.length > 0 && <footer className="entry-footer"><span className="tags-label">Etiquetas:</span> {tags.map((t) => <a key={t.id} className="tag" href={`/tag/${t.slug}`}>#{t.name}</a>)}</footer>}
        {author?.bio && (
          <div className="author-bio"><span className="avatar big">{(author.display_name || author.login).charAt(0).toUpperCase()}</span>
            <div><h2>Publicado por {author.display_name || author.login}</h2><p>{author.bio}</p><a href={`/author/${author.login}`}>Ver todas las publicaciones</a></div></div>
        )}
        {(prev || next) && (
          <nav className="post-navigation">
            {prev ? <a className="prev" href={`/${prev.slug}`}><small>Anterior</small>{prev.title}</a> : <span />}
            {next && <a className="next" href={`/${next.slug}`}><small>Siguiente</small>{next.title}</a>}
          </nav>
        )}
      </article>
      <Comments p={p} user={user} opts={opts} unapproved={unapproved} />
    </>
  );
}
export const singleShellProps = (p: Post, user: User | null) => {
  const meta = builderMeta(p);
  const editable = canEditPost(user, p);
  return p.builder
    ? { className: 'tb-builder-page', fullBleed: true, bare: meta.template === 'canvas', editLink: editable ? { href: `/admin#/builder/${p.id}`, label: '✎ Editar con el constructor' } : null }
    : { className: `single-${p.type}`, editLink: editable ? { href: `/admin#/${p.type}/${p.id}`, label: `✎ Editar ${p.type === 'post' ? 'publicación' : 'página'}` } : null };
};
