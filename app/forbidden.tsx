// 403: contenido que requiere inscripción (por ejemplo, una lección del curso completo)
import { siteContext } from '@/site/context';
import { Message } from '@/site/courses';
import { SiteHead } from '@/site/SiteHead';
import { Shell } from '@/site/Shell';

export default async function Forbidden() {
  const { user, opts, path } = await siteContext();
  const course = path.match(/^\/cursos\/([^/]+)/)?.[1];
  return (
    <>
      <SiteHead opts={opts} />
      <title>{`Contenido del curso – ${opts.blogname}`}</title>
      <Shell opts={opts} user={user} path={path} className="cx-page" fullBleed>
        <Message>
          <div className="cx-ok">🔒</div>
          <h1>Esta lección forma parte del curso completo</h1>
          <p className="cx-lead">Inscríbete para ver todas las lecciones y guardar tu progreso.</p>
          {course && <a className="btn cx-full" href={`/cursos/${course}`}>Ver el curso</a>}
        </Message>
      </Shell>
    </>
  );
}
