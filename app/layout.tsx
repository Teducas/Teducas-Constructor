// Layout raíz: cada sección (sitio público, panel) añade sus propios estilos.
import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic'; // todo se genera en cada petición con los datos actuales

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
