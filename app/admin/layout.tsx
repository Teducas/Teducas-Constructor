// Panel de administración en React: la sesión se comprueba en el servidor antes de mostrar nada.
import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { AdminApp } from '@/admin/Shell';
import type { Me } from '@/admin/lib';
import { can, core, getOptions, getUser } from '@/server/core';

export const metadata = { title: 'Panel · Teducas' };

const THEME = `(function(){try{var p=localStorage.getItem('teducas:admin-theme')||'auto';document.documentElement.dataset.theme=p==='auto'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):p;}catch(e){}})();`;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getUser();
  if (!user) redirect('/login?redirect_to=/admin');
  const c = core();
  const opts = await getOptions(user);
  const me: Me = {
    id: user.id, login: user.login, email: user.email, display_name: user.display_name, role: user.role,
    caps: c.U.ROLES[user.role]?.caps || [],
    pending: can(user, 'moderate_comments') ? c.D.get("SELECT COUNT(*) n FROM comments WHERE status='pending'").n : 0,
    site: { name: opts.blogname, default_comment_status: c.D.getOption('default_comment_status') },
  };
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME }} />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" precedence="default" href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,500;0,600;0,700;1,500&family=Poppins:wght@400;500;600;700&display=swap" />
      <link rel="stylesheet" precedence="default" href="/assets/admin.css" />
      <link rel="stylesheet" precedence="default" href="/assets/builder.css" />
      <Suspense><AdminApp me={me}>{children}</AdminApp></Suspense>
    </>
  );
}
