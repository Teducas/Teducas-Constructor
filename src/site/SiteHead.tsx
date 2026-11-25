// Recursos del sitio público: estilos, fuentes, color de acento y modo claro/oscuro (antes de pintar).
import type { Options } from '@/server/core';

function accentVars(color: string) {
  const accent = /^#[0-9a-f]{6}$/i.test(color) ? color : '#FCB606';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const hex = (k: (v: number) => number) => '#' + [r, g, b].map((v) => Math.round(k(v)).toString(16).padStart(2, '0')).join('');
  return `:root{--accent:${accent};--accent-ink:${lum > 0.55 ? '#000000' : '#FFFFFF'};--accent-fg-dark:${lum < 0.35 ? hex((v) => v + (255 - v) * 0.5) : accent};--accent-fg-light:${lum > 0.45 ? hex((v) => v * 0.55) : accent}}`;
}

export function SiteHead({ opts }: { opts: Options }) {
  const scheme = ['auto', 'dark', 'light'].includes(opts.color_scheme) ? opts.color_scheme : 'auto';
  const themeScript = `(function(){var d='${scheme}';try{if(!/[?&]_cp=/.test(location.search)){var p=localStorage.getItem('teducas:theme');if(p==='light'||p==='dark')d=p;}}catch(e){}if(d==='auto')d=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=d;})();`;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" precedence="default" href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,500;0,600;0,700;1,500&family=Poppins:wght@400;500;600&display=swap" />
      <link rel="stylesheet" precedence="default" href="/assets/theme.css" />
      <link rel="alternate" type="application/rss+xml" title={`${opts.blogname} » Feed`} href="/feed" />
      <style precedence="high" href="teducas-accent">{accentVars(opts.accent_color)}</style>
      <script src="/assets/builder-front.js" defer />
    </>
  );
}
