import { siteContext } from './context';
import { SiteHead } from './SiteHead';
import { SearchForm, Shell } from './Shell';

export async function NotFoundView({ withHead = false }: { withHead?: boolean }) {
  const { user, opts, path } = await siteContext();
  return (
    <>
      {withHead && <SiteHead opts={opts} />}
      <title>{`Página no encontrada – ${opts.blogname}`}</title>
      <Shell opts={opts} user={user} path={path} className="error404">
        <section className="error-404">
          <h1 className="entry-title">¡Vaya! No se puede encontrar esa página.</h1>
          <p>Parece que no hay nada en esta ubicación. ¿Quizás quieras probar con una búsqueda?</p>
          <SearchForm />
        </section>
      </Shell>
    </>
  );
}
