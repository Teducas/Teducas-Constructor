// Modelo del constructor visual: elementos, campos del inspector y bloques prediseñados (portado de public/builder.js)
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Settings = Record<string, any>;
export type Widget = { id: string; type: string; settings: Settings };
export type Column = { id: string; type: 'column'; settings: Settings; widgets: Widget[] };
export type Section = { id: string; type: 'section'; settings: Settings; columns: Column[] };
export type Layout = { version: number; meta: Settings; sections: Section[] };
export type Field = { key: string; label: string; type: string; min?: number; max?: number; placeholder?: string; hint?: string; rows?: number; options?: [string, string][] };
export type Groups = { content?: Field[]; style?: Field[]; advanced?: Field[] };

export const uid = () => 'e' + Math.random().toString(36).slice(2, 10);
export const BRAND = ['#FCB606', '#FA6701', '#501083', '#0066FF', '#000000', '#111212', '#1E1E1E', '#FFFFFF', '#F8F6F0', '#FCF0D4', '#999999'];
export const EMOJIS = ['🎓', '📚', '💡', '🚀', '⭐', '✅', '🧠', '🏆', '💬', '🎯', '🖥️', '⏱️', '✓', '→', '•', '★'];
const F = (key: string, label: string, type: string, extra: Partial<Field> = {}): Field => ({ key, label, type, ...extra });
const ALIGN = F('align', 'Alineación', 'align');
const VARIANTS: [string, string][] = [['primary', 'Principal (amarillo)'], ['outline', 'Contorno'], ['dark', 'Oscuro'], ['light', 'Claro']];
const ANIMS: [string, string][] = [['none', 'Ninguna'], ['fade-up', 'Aparecer hacia arriba'], ['fade', 'Aparecer'], ['zoom', 'Zoom suave'], ['fade-left', 'Desde la izquierda'], ['fade-right', 'Desde la derecha']];
export const advFields = (withPad: boolean): Field[] => [
  F('mt', 'Margen superior (px)', 'range', { min: 0, max: 200 }), F('mb', 'Margen inferior (px)', 'range', { min: 0, max: 200 }),
  ...(withPad ? [F('pad', 'Relleno interior (px)', 'range', { min: 0, max: 120 })] : []),
  F('anim', 'Animación al aparecer', 'select', { options: ANIMS }),
  F('hideDesktop', 'Ocultar en ordenador', 'toggle'), F('hideTablet', 'Ocultar en tableta', 'toggle'), F('hideMobile', 'Ocultar en móvil', 'toggle'),
  F('anchor', 'ID de ancla', 'text', { placeholder: 'ej. contacto', hint: 'Permite enlazar a esta parte con #contacto.' }), F('cls', 'Clases CSS', 'text'),
];

export const TBW: Record<string, { icon: string; cat: string; defaults: Settings; content: Field[]; style: Field[] }> = {
  heading: { icon: 'heading', cat: 'basic', defaults: { text: 'Escribe un título que inspire', tag: 'h2', size: '', color: '', align: 'left', font: 'serif', weight: '' },
    content: [F('text', 'Texto', 'richline'), F('tag', 'Nivel', 'select', { options: [['h1', 'H1 · Título principal'], ['h2', 'H2 · Sección'], ['h3', 'H3 · Subsección'], ['h4', 'H4 · Menor'], ['p', 'Párrafo destacado']] })],
    style: [ALIGN, F('size', 'Tamaño (px)', 'range', { min: 12, max: 110, placeholder: 'auto' }), F('color', 'Color', 'color'), F('font', 'Tipografía', 'select', { options: [['serif', 'Lora · elegante'], ['sans', 'Poppins · moderna']] }), F('weight', 'Grosor', 'select', { options: [['', 'Automático'], ['400', 'Normal'], ['500', 'Medio'], ['600', 'Semi-negrita'], ['700', 'Negrita']] })] },
  text: { icon: 'paragraph', cat: 'basic', defaults: { html: '<p>Escribe aquí tu texto. Puedes usar <b>negrita</b>, <i>cursiva</i> y enlaces.</p>', size: '', color: '', align: 'left' },
    content: [F('html', 'Contenido', 'rich')], style: [ALIGN, F('size', 'Tamaño (px)', 'range', { min: 12, max: 32, placeholder: 'auto' }), F('color', 'Color', 'color')] },
  image: { icon: 'image', cat: 'basic', defaults: { src: '/assets/placeholder.svg', alt: '', width: 100, radius: 16, link: '', caption: '', align: 'center' },
    content: [F('src', 'Imagen', 'image'), F('alt', 'Texto alternativo', 'text', { hint: 'Describe la imagen para lectores de pantalla y buscadores.' }), F('caption', 'Pie de foto', 'text'), F('link', 'Enlace al hacer clic', 'url')],
    style: [ALIGN, F('width', 'Ancho (%)', 'range', { min: 10, max: 100 }), F('radius', 'Esquinas redondeadas (px)', 'range', { min: 0, max: 60 })] },
  button: { icon: 'button', cat: 'basic', defaults: { text: 'Empezar ahora', url: '#', variant: 'primary', size: 'md', align: 'left', newtab: false, full: false, text2: '', url2: '', variant2: 'outline' },
    content: [F('text', 'Texto del botón', 'text'), F('url', 'Enlace', 'url', { placeholder: 'https://… o /pagina o #seccion' }), F('newtab', 'Abrir en una pestaña nueva', 'toggle'), F('text2', 'Segundo botón (opcional)', 'text', { placeholder: 'Déjalo vacío para no mostrarlo' }), F('url2', 'Enlace del segundo botón', 'url')],
    style: [ALIGN, F('variant', 'Estilo', 'select', { options: VARIANTS }), F('variant2', 'Estilo del segundo botón', 'select', { options: VARIANTS }), F('size', 'Tamaño', 'select', { options: [['sm', 'Pequeño'], ['md', 'Mediano'], ['lg', 'Grande']] }), F('full', 'Ocupar todo el ancho', 'toggle')] },
  spacer: { icon: 'spacer', cat: 'basic', defaults: { height: 40 }, content: [F('height', 'Altura (px)', 'range', { min: 4, max: 300 })], style: [] },
  divider: { icon: 'separator', cat: 'basic', defaults: { variant: 'solid', color: '', width: 100, thickness: 1, align: 'center' },
    content: [F('variant', 'Tipo de línea', 'select', { options: [['solid', 'Continua'], ['dashed', 'Discontinua'], ['dots', 'Puntos']] })],
    style: [ALIGN, F('color', 'Color', 'color'), F('width', 'Ancho (%)', 'range', { min: 5, max: 100 }), F('thickness', 'Grosor (px)', 'range', { min: 1, max: 12 })] },
  card: { icon: 'card', cat: 'content', defaults: { image: '/assets/placeholder.svg', tag: 'Curso', title: 'Título de la tarjeta', text: 'Describe en pocas palabras este curso o servicio.', btnText: 'Saber más', btnUrl: '#', bg: '', radius: 18 },
    content: [F('image', 'Imagen', 'image'), F('tag', 'Etiqueta superior', 'text'), F('title', 'Título', 'text'), F('text', 'Descripción', 'textarea'), F('btnText', 'Texto del botón', 'text', { placeholder: 'Vacío = sin botón' }), F('btnUrl', 'Enlace del botón', 'url')],
    style: [F('bg', 'Fondo', 'color'), F('radius', 'Esquinas (px)', 'range', { min: 0, max: 40 })] },
  iconbox: { icon: 'star', cat: 'content', defaults: { icon: '🎓', title: 'Aprende a tu ritmo', text: 'Accede a las clases cuando quieras y desde cualquier dispositivo.', align: 'left', iconColor: '#000000', iconBg: '#FCB606' },
    content: [F('icon', 'Icono', 'icon'), F('title', 'Título', 'text'), F('text', 'Texto', 'textarea')],
    style: [ALIGN, F('iconBg', 'Fondo del icono', 'color'), F('iconColor', 'Color del icono', 'color')] },
  list: { icon: 'list', cat: 'content', defaults: { items: 'Clases en vídeo de alta calidad\nCertificado al finalizar\nAcceso de por vida', icon: '✓', color: '', size: '' },
    content: [F('items', 'Elementos (uno por línea)', 'textarea', { rows: 6 }), F('icon', 'Viñeta', 'icon')],
    style: [F('color', 'Color de la viñeta', 'color'), F('size', 'Tamaño del texto (px)', 'range', { min: 12, max: 28, placeholder: 'auto' })] },
  testimonial: { icon: 'quote', cat: 'content', defaults: { quote: '“Gracias a Teducas aprendí más en un mes que en todo el año.”', name: 'Laura Méndez', role: 'Alumna', image: '' },
    content: [F('quote', 'Testimonio', 'textarea'), F('name', 'Nombre', 'text'), F('role', 'Cargo o descripción', 'text'), F('image', 'Foto (opcional)', 'image')], style: [] },
  counter: { icon: 'counter', cat: 'content', defaults: { number: 1200, prefix: '', suffix: '+', label: 'Alumnos', color: '', align: 'center' },
    content: [F('number', 'Número', 'number'), F('prefix', 'Prefijo', 'text'), F('suffix', 'Sufijo', 'text', { placeholder: '+, %, k…' }), F('label', 'Etiqueta', 'text')],
    style: [ALIGN, F('color', 'Color del número', 'color')] },
  faq: { icon: 'faq', cat: 'content', defaults: { items: '¿Cómo accedo a los cursos? :: Al registrarte recibes acceso inmediato desde tu panel.\n¿Hay certificado? :: Sí, al completar cada curso obtienes un certificado digital.\n¿Puedo pedir un reembolso? :: Tienes 14 días para solicitarlo sin preguntas.' },
    content: [F('items', 'Preguntas', 'textarea', { rows: 9, hint: 'Una por línea, con el formato: Pregunta :: Respuesta' })], style: [] },
  video: { icon: 'video', cat: 'media', defaults: { url: '', ratio: '16/9' },
    content: [F('url', 'Enlace del vídeo', 'url', { placeholder: 'https://www.youtube.com/watch?v=…', hint: 'YouTube, Vimeo o un MP4 de tu biblioteca.' }), F('ratio', 'Proporción', 'select', { options: [['16/9', '16:9 · Panorámico'], ['4/3', '4:3'], ['1/1', '1:1 · Cuadrado'], ['9/16', '9:16 · Vertical']] })], style: [] },
  html: { icon: 'html', cat: 'media', defaults: { code: '<div style="padding:20px;border:1px dashed #555">Tu HTML aquí</div>' }, content: [F('code', 'Código HTML', 'code')], style: [] },
};
export const CATS: [string, string][] = [['basic', 'Básicos'], ['content', 'Contenido'], ['media', 'Multimedia']];
const SECTION_DEFAULTS = { pt: 80, pb: 80, gap: 32, width: 'boxed', valign: 'top' };
export const SECTION_FIELDS: Groups = {
  content: [F('_struct', 'Estructura de columnas', 'struct'), F('width', 'Ancho del contenido', 'select', { options: [['boxed', 'Centrado (contenedor)'], ['full', 'Ancho completo']] }),
    F('minh', 'Altura mínima (% de pantalla)', 'range', { min: 0, max: 100 }), F('valign', 'Alineación vertical', 'select', { options: [['top', 'Arriba'], ['center', 'Centro'], ['bottom', 'Abajo']] }),
    F('gap', 'Espacio entre columnas (px)', 'range', { min: 0, max: 120 })],
  style: [F('bg', 'Color de fondo', 'color'), F('bgImage', 'Imagen de fondo', 'image'), F('overlay', 'Oscurecer la imagen (%)', 'range', { min: 0, max: 95 }), F('overlayColor', 'Color del filtro', 'color'),
    F('color', 'Color del texto', 'color'), F('pt', 'Espacio superior (px)', 'range', { min: 0, max: 240 }), F('pb', 'Espacio inferior (px)', 'range', { min: 0, max: 240 })],
  advanced: advFields(false),
};
export const COLUMN_FIELDS: Groups = {
  content: [F('width', 'Ancho relativo', 'range', { min: 5, max: 100, hint: 'Se reparte en proporción con las demás columnas.' })],
  style: [ALIGN, F('bg', 'Fondo', 'color'), F('pad', 'Relleno (px)', 'range', { min: 0, max: 100 }), F('radius', 'Esquinas (px)', 'range', { min: 0, max: 50 })],
  advanced: advFields(false),
};
export const STRUCTS = [[100], [50, 50], [33, 33, 33], [25, 25, 25, 25], [66, 33], [33, 66], [25, 50, 25]];

// ---------- fábrica de elementos ----------
type Item = [string, Settings];
export const mkWidget = (type: string, s: Settings = {}): Widget => ({ id: uid(), type, settings: { ...TBW[type].defaults, ...s } });
export const mkColumn = (w: number, widgets: Widget[] = [], s: Settings = {}): Column => ({ id: uid(), type: 'column', settings: { width: w, ...s }, widgets });
export const mkSection = (settings: Settings, cols: { w: number; items?: Item[]; s?: Settings }[]): Section =>
  ({ id: uid(), type: 'section', settings: { ...SECTION_DEFAULTS, ...settings }, columns: cols.map((c) => mkColumn(c.w, (c.items || []).map(([t, s]) => mkWidget(t, s)), c.s)) });
export const mkSectionWith = (w: Widget): Section => ({ id: uid(), type: 'section', settings: { ...SECTION_DEFAULTS }, columns: [mkColumn(100, [w])] });
export function reId<T>(n: T): T {
  const c = JSON.parse(JSON.stringify(n));
  const walk = (x: any) => { x.id = uid(); (x.columns || []).forEach(walk); (x.widgets || []).forEach(walk); };
  walk(c);
  return c;
}

// ---------- bloques prediseñados ----------
const H = (text: string, s: Settings = {}): Item => ['heading', { text, ...s }];
const Tx = (html: string, s: Settings = {}): Item => ['text', { html: `<p>${html}</p>`, ...s }];
const kicker = (t: string, align = 'left') => H(t, { tag: 'p', font: 'sans', size: 13, weight: '600', color: '#FCB606', align });
const head = (k: string, title: string, sub?: string) => mkSection({ pb: 24 }, [{ w: 100, items: [kicker(k, 'center'), H(title, { align: 'center' }), ...(sub ? [Tx(sub, { align: 'center', size: 18 })] : [])] }]);
export const BLOCKS: { id: string; name: string; desc: string; make: () => Section[] }[] = [
  { id: 'hero', name: 'Portada con imagen', desc: 'Título grande, texto, dos botones e imagen.', make: () => [mkSection({ bg: '#0A0A0A', valign: 'center', pt: 110, pb: 110, gap: 56 }, [
    { w: 55, items: [kicker('Nueva temporada de cursos'), H('Aprende algo nuevo cada día', { tag: 'h1' }), Tx('Cursos prácticos creados por expertos para que avances a tu ritmo, desde cualquier lugar.', { size: 19 }),
      ['button', { text: 'Ver cursos', url: '#cursos', size: 'lg', text2: 'Cómo funciona', url2: '#como-funciona' }]] },
    { w: 45, items: [['image', { radius: 28, anim: 'zoom' }]] }])] },
  { id: 'hero-center', name: 'Portada centrada', desc: 'Mensaje principal centrado con llamada a la acción.', make: () => [mkSection({ bg: '#000000', pt: 130, pb: 130 }, [
    { w: 100, items: [kicker('Teducas', 'center'), H('Educación que se adapta a ti', { tag: 'h1', align: 'center' }), Tx('Aprende, enseña y comparte conocimiento en una plataforma pensada para crecer.', { align: 'center', size: 19 }),
      ['button', { text: 'Empezar gratis', url: '#', size: 'lg', align: 'center', text2: 'Hablar con nosotros', url2: '#contacto' }]] }])] },
  { id: 'features', name: 'Características', desc: 'Tres ventajas con icono.', make: () => [head('Por qué elegirnos', '¿Por qué aprender con Teducas?'), mkSection({ pt: 24, anchor: 'como-funciona' }, [
    { w: 33, items: [['iconbox', { icon: '🎓', title: 'Profesores expertos', text: 'Aprende de profesionales con años de experiencia real.', anim: 'fade-up' }]] },
    { w: 33, items: [['iconbox', { icon: '⏱️', title: 'A tu ritmo', text: 'Accede a las clases cuando quieras, sin horarios.', anim: 'fade-up' }]] },
    { w: 33, items: [['iconbox', { icon: '🏆', title: 'Certificado', text: 'Obtén un certificado al completar cada curso.', anim: 'fade-up' }]] }])] },
  { id: 'courses', name: 'Cursos destacados', desc: 'Título y tres tarjetas de curso.', make: () => [head('Catálogo', 'Cursos destacados', 'Elige por dónde empezar.'), mkSection({ pt: 24, anchor: 'cursos' }, [
    { w: 33, items: [['card', { title: 'Diseño gráfico desde cero', tag: 'Diseño', text: '12 lecciones · Nivel inicial', anim: 'fade-up' }]] },
    { w: 33, items: [['card', { title: 'Marketing digital práctico', tag: 'Marketing', text: '18 lecciones · Nivel intermedio', anim: 'fade-up' }]] },
    { w: 33, items: [['card', { title: 'Programación web', tag: 'Tecnología', text: '24 lecciones · Nivel inicial', anim: 'fade-up' }]] }])] },
  { id: 'text-image', name: 'Texto e imagen', desc: 'Imagen a un lado y texto con lista al otro.', make: () => [mkSection({ valign: 'center', gap: 64 }, [
    { w: 50, items: [['image', { radius: 24, anim: 'fade-right' }]] },
    { w: 50, items: [kicker('Nuestro método'), H('Aprende haciendo, no solo mirando'), Tx('Cada curso combina vídeo, ejercicios y proyectos reales para que lo aprendido se quede contigo.'),
      ['list', {}], ['button', { text: 'Conoce el método', url: '#' }]] }])] },
  { id: 'stats', name: 'Cifras', desc: 'Cuatro contadores animados sobre fondo amarillo.', make: () => [mkSection({ bg: '#FCB606', color: '#000000', pt: 64, pb: 64 }, [
    { w: 25, items: [['counter', { number: 12000, suffix: '+', label: 'Alumnos', color: '#000000' }]] },
    { w: 25, items: [['counter', { number: 85, suffix: '', label: 'Cursos', color: '#000000' }]] },
    { w: 25, items: [['counter', { number: 98, suffix: '%', label: 'Satisfacción', color: '#000000' }]] },
    { w: 25, items: [['counter', { number: 40, suffix: '+', label: 'Profesores', color: '#000000' }]] }])] },
  { id: 'testimonials', name: 'Testimonios', desc: 'Tres opiniones de alumnos.', make: () => [head('Opiniones', 'Lo que dicen nuestros alumnos'), mkSection({ pt: 24 }, [
    { w: 33, items: [['testimonial', { anim: 'fade-up' }]] },
    { w: 33, items: [['testimonial', { quote: '“Las clases son claras y puedo verlas en el móvil mientras viajo.”', name: 'Carlos Ruiz', role: 'Estudiante de marketing', anim: 'fade-up' }]] },
    { w: 33, items: [['testimonial', { quote: '“El certificado me ayudó a conseguir mi primer trabajo en diseño.”', name: 'Ana Torres', role: 'Diseñadora', anim: 'fade-up' }]] }])] },
  { id: 'cta', name: 'Llamada a la acción', desc: 'Banda amarilla con título y botón.', make: () => [mkSection({ bg: '#FCB606', color: '#000000', valign: 'center', pt: 72, pb: 72 }, [
    { w: 66, items: [H('Empieza hoy tu próximo curso'), Tx('Únete a miles de personas que ya aprenden con Teducas.', { size: 18 })] },
    { w: 33, items: [['button', { text: 'Quiero empezar', url: '#', variant: 'dark', size: 'lg', align: 'right' }]] }])] },
  { id: 'faq', name: 'Preguntas frecuentes', desc: 'Título a la izquierda y desplegables a la derecha.', make: () => [mkSection({ gap: 56 }, [
    { w: 40, items: [kicker('Ayuda'), H('Preguntas frecuentes'), Tx('¿No encuentras lo que buscas? <a href="#contacto">Escríbenos</a>.')] },
    { w: 60, items: [['faq', {}]] }])] },
  { id: 'contact', name: 'Contacto', desc: 'Datos de contacto y botón para escribir.', make: () => [mkSection({ bg: '#0A0A0A', anchor: 'contacto', pt: 96, pb: 96 }, [
    { w: 50, items: [kicker('Contacto'), H('Hablemos'), Tx('Cuéntanos qué necesitas y te responderemos en menos de 24 horas.'), ['button', { text: 'Escríbenos', url: 'mailto:hola@teducas.com' }]] },
    { w: 50, items: [['list', { items: 'hola@teducas.com\nLunes a viernes, 9:00 – 18:00\nRespuesta en menos de 24 h', icon: '→' }]] }])] },
];
export const PAGES = [
  { id: 'blank', name: 'En blanco', desc: 'Empieza desde cero.', blocks: [] as string[] },
  { id: 'landing', name: 'Landing de curso', desc: 'Portada, ventajas, cursos, cifras, opiniones, FAQ y llamada a la acción.', blocks: ['hero', 'features', 'courses', 'stats', 'testimonials', 'faq', 'cta'] },
  { id: 'about', name: 'Sobre nosotros', desc: 'Presentación, método, cifras y testimonios.', blocks: ['hero-center', 'text-image', 'stats', 'testimonials', 'cta'] },
  { id: 'contact', name: 'Contacto', desc: 'Portada breve, contacto y preguntas.', blocks: ['hero-center', 'contact', 'faq'] },
];
export const blockSections = (id: string) => BLOCKS.find((b) => b.id === id)!.make();

// Pegado en el lienzo: solo etiquetas y atributos seguros (igual que el editor de bloques)
export function cleanPasted(html: string) {
  const t = document.createElement('template'); t.innerHTML = html;
  const ALLOWED = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'A', 'STRONG', 'B', 'EM', 'I', 'S', 'BR', 'IMG', 'FIGURE', 'FIGCAPTION', 'HR', 'SUB', 'SUP']);
  const walk = (node: Element | DocumentFragment) => {
    for (const el of [...node.children]) {
      walk(el);
      if (!ALLOWED.has(el.tagName)) { if (['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE'].includes(el.tagName)) el.remove(); else el.replaceWith(...el.childNodes); continue; }
      for (const a of [...el.attributes]) if (!(el.tagName === 'A' && a.name === 'href') && !(el.tagName === 'IMG' && (a.name === 'src' || a.name === 'alt'))) el.removeAttribute(a.name);
      if (el.tagName === 'A' && /^\s*javascript:/i.test(el.getAttribute('href') || '')) el.removeAttribute('href');
    }
  };
  walk(t.content);
  const out = document.createElement('div'); let p: HTMLElement | null = null;
  for (const n of [...t.content.childNodes]) {
    const isBlock = n.nodeType === 1 && /^(P|H\d|UL|OL|BLOCKQUOTE|PRE|FIGURE|HR)$/.test((n as Element).tagName);
    if (isBlock) { p = null; out.append(n); } else if (n.nodeType === 3 && !n.textContent?.trim() && !p) continue;
    else { if (!p) { p = document.createElement('p'); out.append(p); } p.append(n); }
  }
  return out.innerHTML;
}
