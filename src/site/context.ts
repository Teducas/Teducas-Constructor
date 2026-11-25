import { currentPath, getOptions, getUser } from '@/server/core';

// Datos comunes de cada petición del sitio público
export async function siteContext() {
  const user = await getUser();
  const opts = await getOptions(user);
  const path = await currentPath();
  return { user, opts, path };
}
export async function pageTitle(title?: string) {
  const { opts } = await siteContext();
  return title ? `${title} – ${opts.blogname}` : `${opts.blogname}${opts.blogdescription ? ' – ' + opts.blogdescription : ''}`;
}
export const pageNumber = (n?: string) => { const v = Number(n); return Number.isInteger(v) && v >= 1 ? v : NaN; };
