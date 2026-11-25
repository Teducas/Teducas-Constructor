'use strict';
/* Teducas Builder — constructor visual de páginas (usa las utilidades globales de admin.js y editor.js) */

Object.assign(ICONS, {
  video: '<rect x="2" y="5" width="15" height="14" rx="2"/><path d="m17 10 5-3v10l-5-3"/>',
  card: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 11h18M7 15h6"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  counter: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  faq: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
  spacer: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  section: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 4v16"/>',
});

const tbUid = () => 'e' + Math.random().toString(36).slice(2, 10);
const TB_BRAND = ['#FCB606', '#FA6701', '#501083', '#0066FF', '#000000', '#111212', '#1E1E1E', '#FFFFFF', '#F8F6F0', '#FCF0D4', '#999999'];
const F = (key, label, type, extra = {}) => ({ key, label, type, ...extra });
const ALIGN = F('align', 'Alineación', 'align');
const VARIANTS = [['primary', 'Principal (amarillo)'], ['outline', 'Contorno'], ['dark', 'Oscuro'], ['light', 'Claro']];
const ANIMS = [['none', 'Ninguna'], ['fade-up', 'Aparecer hacia arriba'], ['fade', 'Aparecer'], ['zoom', 'Zoom suave'], ['fade-left', 'Desde la izquierda'], ['fade-right', 'Desde la derecha']];
const advFields = (withPad) => [
  F('mt', 'Margen superior (px)', 'range', { min: 0, max: 200 }), F('mb', 'Margen inferior (px)', 'range', { min: 0, max: 200 }),
  ...(withPad ? [F('pad', 'Relleno interior (px)', 'range', { min: 0, max: 120 })] : []),
  F('anim', 'Animación al aparecer', 'select', { options: ANIMS }),
  F('hideDesktop', 'Ocultar en ordenador', 'toggle'), F('hideTablet', 'Ocultar en tableta', 'toggle'), F('hideMobile', 'Ocultar en móvil', 'toggle'),
  F('anchor', 'ID de ancla', 'text', { placeholder: 'ej. contacto', hint: 'Permite enlazar a esta parte con #contacto.' }), F('cls', 'Clases CSS', 'text'),
];

const TBW = {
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
const TB_CATS = [['basic', 'Básicos'], ['content', 'Contenido'], ['media', 'Multimedia']];
const SECTION_DEFAULTS = { pt: 80, pb: 80, gap: 32, width: 'boxed', valign: 'top' };
const SECTION_FIELDS = {
  content: [F('_struct', 'Estructura de columnas', 'struct'), F('width', 'Ancho del contenido', 'select', { options: [['boxed', 'Centrado (contenedor)'], ['full', 'Ancho completo']] }),
    F('minh', 'Altura mínima (% de pantalla)', 'range', { min: 0, max: 100 }), F('valign', 'Alineación vertical', 'select', { options: [['top', 'Arriba'], ['center', 'Centro'], ['bottom', 'Abajo']] }),
    F('gap', 'Espacio entre columnas (px)', 'range', { min: 0, max: 120 })],
  style: [F('bg', 'Color de fondo', 'color'), F('bgImage', 'Imagen de fondo', 'image'), F('overlay', 'Oscurecer la imagen (%)', 'range', { min: 0, max: 95 }), F('overlayColor', 'Color del filtro', 'color'),
    F('color', 'Color del texto', 'color'), F('pt', 'Espacio superior (px)', 'range', { min: 0, max: 240 }), F('pb', 'Espacio inferior (px)', 'range', { min: 0, max: 240 })],
  advanced: advFields(false),
};
const COLUMN_FIELDS = {
  content: [F('width', 'Ancho relativo', 'range', { min: 5, max: 100, hint: 'Se reparte en proporción con las demás columnas.' })],
  style: [ALIGN, F('bg', 'Fondo', 'color'), F('pad', 'Relleno (px)', 'range', { min: 0, max: 100 }), F('radius', 'Esquinas (px)', 'range', { min: 0, max: 50 })],
  advanced: advFields(false),
};
const STRUCTS = [[100], [50, 50], [33, 33, 33], [25, 25, 25, 25], [66, 33], [33, 66], [25, 50, 25]];

// ---------- fábrica de elementos ----------
const mkWidget = (type, s = {}) => ({ id: tbUid(), type, settings: { ...TBW[type].defaults, ...s } });
const mkColumn = (w, widgets = [], s = {}) => ({ id: tbUid(), type: 'column', settings: { width: w, ...s }, widgets });
function mkSection(settings, cols) {
  return { id: tbUid(), type: 'section', settings: { ...SECTION_DEFAULTS, ...settings }, columns: cols.map((c) => mkColumn(c.w, (c.items || []).map(([t, s]) => mkWidget(t, s)), c.s)) };
}
const mkSectionWith = (w) => ({ id: tbUid(), type: 'section', settings: { ...SECTION_DEFAULTS }, columns: [mkColumn(100, [w])] });
function reId(n) {
  const c = JSON.parse(JSON.stringify(n));
  const walk = (x) => { x.id = tbUid(); (x.columns || []).forEach(walk); (x.widgets || []).forEach(walk); };
  walk(c);
  return c;
}

// ---------- bloques prediseñados ----------
const H = (text, s = {}) => ['heading', { text, ...s }];
const Tx = (html, s = {}) => ['text', { html: `<p>${html}</p>`, ...s }];
const kicker = (t, align = 'left') => H(t, { tag: 'p', font: 'sans', size: 13, weight: '600', color: '#FCB606', align });
const head = (k, title, sub) => mkSection({ pb: 24 }, [{ w: 100, items: [kicker(k, 'center'), H(title, { align: 'center' }), ...(sub ? [Tx(sub, { align: 'center', size: 18 })] : [])] }]);
const TB_BLOCKS = [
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
  { id: 'courses', name: 'Cursos destacados', desc: 'Título y tres tarjetas de curso.', make: () => [Object.assign(head('Catálogo', 'Cursos destacados', 'Elige por dónde empezar.'), {}), mkSection({ pt: 24, anchor: 'cursos' }, [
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
const TB_PAGES = [
  { id: 'blank', name: 'En blanco', desc: 'Empieza desde cero.', blocks: [] },
  { id: 'landing', name: 'Landing de curso', desc: 'Portada, ventajas, cursos, cifras, opiniones, FAQ y llamada a la acción.', blocks: ['hero', 'features', 'courses', 'stats', 'testimonials', 'faq', 'cta'] },
  { id: 'about', name: 'Sobre nosotros', desc: 'Presentación, método, cifras y testimonios.', blocks: ['hero-center', 'text-image', 'stats', 'testimonials', 'cta'] },
  { id: 'contact', name: 'Contacto', desc: 'Portada breve, contacto y preguntas.', blocks: ['hero-center', 'contact', 'faq'] },
];
const blockSections = (id) => TB_BLOCKS.find((b) => b.id === id).make();

function tbThumb(sections) {
  return `<div class="th">${sections.slice(0, 3).map((s) => `<div class="th-sec" style="background:${esc(s.settings.bg || '#1E1E1E')}">${s.columns.map((c) => `<div class="th-col" style="flex:${Number(c.settings.width) || 1}">${c.widgets.slice(0, 4).map((w) => `<i class="th-${w.type}"></i>`).join('')}</div>`).join('')}</div>`).join('')}</div>`;
}

// ================= vista del constructor =================
async function Builder(id) {
  if (!can('edit_pages')) throw new Error('No tienes permiso para editar páginas.');
  document.body.classList.add('fullscreen');
  const root = mount('tb-app');
  const [post, tplData] = await Promise.all([id ? api('GET', '/api/posts/' + id) : null, api('GET', '/api/builder/templates').catch(() => [])]);
  if (post && post.type !== 'page') throw new Error('El constructor visual solo está disponible para páginas.');
  let templates = tplData;
  let layout = post && post.builder && Array.isArray(post.builder.sections) ? post.builder : { version: 1, meta: {}, sections: [] };
  layout.meta = { template: 'full', showTitle: false, ...(layout.meta || {}) };
  if (post && !post.builder && String(post.content || '').trim()) layout.sections = [mkSection({ pt: 64, pb: 64 }, [{ w: 100, items: [['text', { html: post.content }]] }])];
  const P = { id: post?.id || null, title: post?.title || '', slug: post?.slug || '', status: post?.status || 'draft', link: post?.link || '' };
  let selId = null; let sideTab = 'elements'; let fieldTab = 'content'; let saving = false;
  let addTarget = null; let insertAnchor = null; let dragPayload = null;
  let fdoc = null; let froot = null;
  const snapshot = () => JSON.stringify({ l: layout, t: P.title, s: P.slug });
  let saved = snapshot();
  const isDirty = () => snapshot() !== saved;
  const isPublished = () => ['publish', 'future', 'private'].includes(P.status);
  let hist = [JSON.stringify(layout)]; let hi = 0;

  root.innerHTML = `
  <header class="tb-top">
    <div class="tb-top-l">
      <a class="tb-back" href="#/pages" title="Salir del constructor"><span class="brand-mark"></span></a>
      <button class="tb-title-btn" data-act="page-tab" title="Ajustes de la página"><span class="tb-title-text"></span><small class="tb-status"></small></button>
    </div>
    <div class="tb-devices" role="group" aria-label="Vista">
      <button class="icon-btn active" data-device="desktop" title="Ordenador">${icon('desktop')}</button>
      <button class="icon-btn" data-device="tablet" title="Tableta">${icon('tablet')}</button>
      <button class="icon-btn" data-device="mobile" title="Móvil">${icon('mobile')}</button>
    </div>
    <div class="tb-top-r">
      <button class="icon-btn" data-act="frame-theme" title="Ver la página en modo claro u oscuro">${icon('sun')}</button>
      ${themeButton()}
      <button class="icon-btn" data-act="undo" title="Deshacer (Ctrl+Z)">${icon('undo')}</button>
      <button class="icon-btn" data-act="redo" title="Rehacer (Ctrl+Y)">${icon('redo')}</button>
      <button class="icon-btn" data-act="layers-tab" title="Capas">${icon('layers')}</button>
      <span class="tb-save-state"></span>
      <button class="button" data-act="preview">${icon('eye')}<span>Vista previa</span></button>
      <button class="button-link" data-act="save-draft">Guardar borrador</button>
      <button class="button button-primary" data-act="publish">Publicar</button>
      <div class="dropdown"><button class="icon-btn" data-act="more" title="Más opciones">${icon('more')}</button>
        <div class="dropdown-menu" hidden>
          <button data-act="view-page">${icon('external')}Ver la página publicada</button>
          <button data-act="save-page-tpl">${icon('star')}Guardar página como plantilla</button>
          <button data-act="choose-template">${icon('layers')}Cambiar a otra plantilla</button>
          <hr><button data-act="export">${icon('download')}Exportar diseño (.json)</button>
          <button data-act="import">${icon('upload')}Importar diseño</button>
          <hr><button data-act="shortcuts">${icon('more')}Atajos de teclado</button>
        </div></div>
    </div>
  </header>
  <div class="tb-body">
    <aside class="tb-panel" aria-label="Panel del constructor"></aside>
    <main class="tb-stage" data-device="desktop"><div class="tb-frame-wrap"><iframe class="tb-frame" title="Lienzo de la página"></iframe></div></main>
  </div>
  <input type="file" accept="application/json,.json" hidden data-import-file>`;

  const panel = $('.tb-panel', root); const stage = $('.tb-stage', root); const frame = $('.tb-frame', root);

  // ---------- modelo ----------
  function findNode(nid) {
    if (!nid) return null;
    for (const [si, s] of layout.sections.entries()) {
      if (s.id === nid) return { node: s, kind: 'section', list: layout.sections, index: si, section: s };
      for (const [ci, c] of s.columns.entries()) {
        if (c.id === nid) return { node: c, kind: 'column', list: s.columns, index: ci, section: s, column: c };
        for (const [wi, w] of c.widgets.entries()) if (w.id === nid) return { node: w, kind: 'widget', list: c.widgets, index: wi, section: s, column: c };
      }
    }
    return null;
  }
  const labelOf = (n) => (n.kind === 'widget' ? TB.LABELS[n.node.type] : n.kind === 'section' ? 'Sección' : 'Columna');
  const pushHist = debounce(() => { const s = JSON.stringify(layout); if (s !== hist[hi]) { hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 120) hist.shift(); hi = hist.length - 1; } updateHeader(); }, 350);
  function changed() { pushHist(); updateHeader(); }
  function restore(s) { layout = JSON.parse(s); if (!findNode(selId)) selId = null; renderCanvas(); renderPanel(); updateHeader(); }
  function undo() { const s = JSON.stringify(layout); if (s !== hist[hi]) { hist = hist.slice(0, hi + 1); hist.push(s); hi = hist.length - 1; } if (hi > 0) restore(hist[--hi]); }
  function redo() { if (hi < hist.length - 1) restore(hist[++hi]); }
  function commit(selectId) { renderCanvas(); changed(); if (selectId !== undefined) select(selectId, { scroll: true }); }

  function duplicate(nid) {
    const n = findNode(nid); if (!n) return;
    const copy = reId(n.node); n.list.splice(n.index + 1, 0, copy); commit(copy.id);
  }
  function remove(nid) {
    const n = findNode(nid); if (!n) return;
    if (n.kind === 'column' && n.list.length === 1) { layout.sections.splice(findNode(n.section.id).index, 1); }
    else n.list.splice(n.index, 1);
    selId = null; commit(null);
  }
  function moveSection(nid, d) {
    const n = findNode(nid); if (!n || n.kind !== 'section') return;
    const j = n.index + d; if (j < 0 || j >= layout.sections.length) return;
    [layout.sections[n.index], layout.sections[j]] = [layout.sections[j], layout.sections[n.index]];
    commit(nid);
  }
  function setStructure(sec, widths) {
    const cols = sec.columns;
    while (cols.length < widths.length) cols.push(mkColumn(widths[cols.length]));
    while (cols.length > widths.length) { const extra = cols.pop(); cols[cols.length - 1].widgets.push(...extra.widgets); }
    cols.forEach((c, i) => { c.settings = { ...(c.settings || {}), width: widths[i] }; });
  }
  function insertSections(secs, t) {
    let idx = layout.sections.length;
    if (t && t.mode === 'section') { const n = findNode(t.secId); if (n) idx = n.index + (t.before ? 0 : 1); }
    else if (t && t.mode === 'col') { const n = findNode(t.colId); if (n) idx = findNode(n.section.id).index + 1; }
    layout.sections.splice(idx, 0, ...secs);
  }
  function addWidget(type, settings) {
    const w = mkWidget(type, settings);
    const target = addTarget && findNode(addTarget);
    const anchor = findNode(selId) || findNode(insertAnchor);
    if (target && target.kind === 'column') target.node.widgets.push(w);
    else if (anchor && anchor.kind === 'widget') anchor.list.splice(anchor.index + 1, 0, w);
    else if (anchor && anchor.kind === 'column') anchor.node.widgets.push(w);
    else if (anchor && anchor.kind === 'section') anchor.node.columns[0].widgets.push(w);
    else layout.sections.push(mkSectionWith(w));
    addTarget = null; insertAnchor = w.id;
    commit(w.id);
  }
  function addBlock(secs, afterId) {
    const anchor = findNode(afterId || selId || insertAnchor);
    let idx = layout.sections.length;
    if (anchor) idx = findNode(anchor.section.id).index + 1;
    layout.sections.splice(idx, 0, ...secs);
    commit(secs[0].id);
  }

  // ---------- lienzo ----------
  function addZone() {
    return `<div class="tbe-add-zone" data-tbe-zone="end"><div class="tbe-add-btns"><button type="button" class="tbe-primary" data-tbe="new-section">＋ Añadir sección</button><button type="button" class="tbe-secondary" data-tbe="open-blocks">★ Bloques prediseñados</button></div>
      <div class="tbe-structs" hidden>${STRUCTS.map((s) => `<button type="button" data-tbe="struct" data-struct="${s.join(',')}" title="${s.length} columna${s.length > 1 ? 's' : ''}">${s.map((w) => `<i style="flex:${w}"></i>`).join('')}</button>`).join('')}</div>
      <p>o arrastra aquí un elemento o un bloque</p></div>`;
  }
  function renderCanvas() {
    if (!froot) return;
    const sy = fdoc.defaultView.scrollY;
    froot.innerHTML = (layout.meta.showTitle ? `<header class="tb-page-head"><div class="tb-container"><h1 class="tb-page-title">${esc(P.title || 'Página sin título')}</h1></div></header>` : '')
      + (layout.sections.length ? '' : '<div class="tbe-empty-page"><h2>Tu página está vacía</h2><p>Añade una sección o empieza con un bloque prediseñado.</p></div>')
      + TB.renderLayout(layout, { edit: true }) + addZone();
    fdoc.defaultView.scrollTo(0, sy);
    markSelection();
  }
  function markSelection() {
    if (!fdoc) return;
    fdoc.querySelectorAll('.tbe-selected').forEach((e) => e.classList.remove('tbe-selected'));
    if (selId) { const el = fdoc.querySelector(`[data-tb-id="${CSS.escape(selId)}"]`); if (el) el.classList.add('tbe-selected'); }
  }
  function select(nid, o = {}) {
    selId = nid && findNode(nid) ? nid : null;
    if (selId) { addTarget = null; insertAnchor = selId; }
    markSelection(); renderPanel();
    if (o.scroll && selId && fdoc) { const el = fdoc.querySelector(`[data-tb-id="${CSS.escape(selId)}"]`); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  function loadFrame() {
    froot = null;
    frame.src = `/builder-frame?template=${layout.meta.template === 'canvas' ? 'canvas' : 'full'}`;
  }
  frame.addEventListener('load', () => {
    fdoc = frame.contentDocument; froot = fdoc.getElementById('tb-root');
    if (!froot) return;
    const line = fdoc.createElement('div'); line.className = 'tbe-drop-line'; fdoc.body.append(line);
    $('[data-act="frame-theme"]', root).innerHTML = icon(fdoc.documentElement.dataset.theme === 'light' ? 'moon' : 'sun');
    bindFrame(); renderCanvas();
  });

  function bindFrame() {
    fdoc.addEventListener('click', (e) => {
      if (e.target.closest('a')) e.preventDefault();
      const act = e.target.closest('[data-tbe]');
      if (act) { e.preventDefault(); e.stopPropagation(); frameAction(act.dataset.tbe, act); return; }
      const el = e.target.closest('#tb-root [data-tb-id]');
      if (el) { if (el.dataset.tbId !== selId) select(el.dataset.tbId); }
      else if (!e.target.closest('#tb-root')) toast('La cabecera y el pie se editan en Diseño → Estudio de diseño y Navegación.', 'info', 3500);
      else select(null);
    }, true);
    fdoc.addEventListener('submit', (e) => e.preventDefault(), true);
    fdoc.addEventListener('focusin', (e) => {
      const ed = e.target.closest('[data-tb-field]'); if (!ed) return;
      const w = ed.closest('[data-tb-id]'); if (w && w.dataset.tbId !== selId) select(w.dataset.tbId);
    });
    fdoc.addEventListener('input', (e) => {
      const ed = e.target.closest('[data-tb-field]'); if (!ed) return;
      const n = findNode(ed.closest('[data-tb-id]').dataset.tbId); if (!n) return;
      let html = ed.innerHTML; if (html === '<br>') html = '';
      n.node.settings[ed.dataset.tbField] = html;
      changed(); syncPanelField(n.node.id, ed.dataset.tbField, html);
    });
    fdoc.addEventListener('keydown', (e) => {
      const ed = e.target.closest && e.target.closest('[data-tb-field]');
      if (ed) {
        const multiline = ed.dataset.tbField === 'html';
        if (e.key === 'Enter' && !multiline && !e.shiftKey) { e.preventDefault(); ed.blur(); return; }
        if (e.key === 'Escape') { ed.blur(); return; }
      }
      onKey(e);
    });
    fdoc.addEventListener('paste', (e) => {
      const ed = e.target.closest && e.target.closest('[data-tb-field]'); if (!ed) return;
      e.preventDefault();
      const html = e.clipboardData.getData('text/html'); const text = e.clipboardData.getData('text/plain');
      if (ed.dataset.tbField === 'html' && html) fdoc.execCommand('insertHTML', false, cleanPasted(html));
      else fdoc.execCommand('insertText', false, text);
    });
    // Arrastrar y soltar
    fdoc.addEventListener('dragstart', (e) => {
      const h = e.target.closest && e.target.closest('[data-tbe-drag]'); if (!h) return;
      const w = h.closest('[data-tb-id]');
      dragPayload = { kind: 'move', id: w.dataset.tbId };
      e.dataTransfer.setData('text/plain', 'tb-move'); e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setDragImage(w, 24, 24); } catch { /* */ }
      setTimeout(() => w.classList.add('tbe-dragging'), 0);
    });
    fdoc.addEventListener('dragover', (e) => {
      const files = !dragPayload && e.dataTransfer.types.includes('Files');
      if (!dragPayload && !files) return;
      e.preventDefault(); showLine(computeDrop(e));
    });
    fdoc.addEventListener('dragleave', (e) => { if (!e.relatedTarget) hideLine(); });
    fdoc.addEventListener('drop', async (e) => {
      const t = computeDrop(e); hideLine();
      if (dragPayload) { e.preventDefault(); const p = dragPayload; dragPayload = null; applyDrop(p, t); return; }
      const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      try { toast('Subiendo imagen…', 'info', 1500); const m = await uploadFile(file); applyDrop({ kind: 'widget', type: 'image', settings: { src: m.url, alt: m.alt || '' } }, t); } catch (err) { errToast(err); }
    });
    fdoc.addEventListener('dragend', () => { dragPayload = null; hideLine(); fdoc.querySelectorAll('.tbe-dragging').forEach((x) => x.classList.remove('tbe-dragging')); });
  }

  function computeDrop(e) {
    const p = dragPayload || { kind: 'file' };
    const t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
    if (!t || t.closest('[data-tbe-zone]') || !t.closest('#tb-root')) return { mode: 'end' };
    const secEl = t.closest('.tb-section[data-tb-id]');
    if (!secEl) return { mode: 'end' };
    const sr = secEl.getBoundingClientRect();
    const sectionMode = () => { const before = e.clientY < sr.top + sr.height / 2; return { mode: 'section', secId: secEl.dataset.tbId, before, y: before ? sr.top : sr.bottom, x: sr.left, w: sr.width }; };
    if (p.kind === 'block' || p.kind === 'tpl') return sectionMode();
    let colEl = t.closest('.tb-col[data-tb-id]');
    if (!colEl) {
      // Fuera de una columna pero dentro de la sección: usar la columna más cercana salvo en los bordes
      if (e.clientY < sr.top + 28 || e.clientY > sr.bottom - 28) return sectionMode();
      const cols = [...secEl.querySelectorAll('.tb-row > .tb-col[data-tb-id]')];
      colEl = cols.find((c) => { const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right; })
        || cols.reduce((best, c) => { const r = c.getBoundingClientRect(); const d = Math.abs(e.clientX - (r.left + r.width / 2)); return !best || d < best.d ? { c, d } : best; }, null)?.c;
      if (!colEl) return sectionMode();
    }
    const ws = [...colEl.children].filter((c) => c.classList.contains('tb-widget') && !c.classList.contains('tbe-dragging'));
    let index = ws.length;
    for (let i = 0; i < ws.length; i++) { const r = ws[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { index = i; break; } }
    const cr = colEl.getBoundingClientRect();
    const y = !ws.length ? cr.top + cr.height / 2 : index < ws.length ? ws[index].getBoundingClientRect().top - 10 : ws[ws.length - 1].getBoundingClientRect().bottom + 10;
    return { mode: 'col', colId: colEl.dataset.tbId, index, y, x: cr.left, w: cr.width };
  }
  function showLine(t) {
    const line = fdoc.querySelector('.tbe-drop-line'); const zone = fdoc.querySelector('[data-tbe-zone]');
    if (zone) zone.classList.toggle('tbe-over', t.mode === 'end');
    if (t.mode === 'end') { line.style.display = 'none'; return; }
    const win = fdoc.defaultView;
    Object.assign(line.style, { display: 'block', top: t.y + win.scrollY - 2 + 'px', left: t.x + win.scrollX + 'px', width: t.w + 'px' });
  }
  function hideLine() {
    if (!fdoc) return;
    const line = fdoc.querySelector('.tbe-drop-line'); if (line) line.style.display = 'none';
    const zone = fdoc.querySelector('[data-tbe-zone]'); if (zone) zone.classList.remove('tbe-over');
  }
  function applyDrop(p, t) {
    if (p.kind === 'move') {
      const src = findNode(p.id); if (!src) return;
      if (t.mode === 'col') {
        const dest = findNode(t.colId); if (!dest) return;
        let idx = t.index;
        src.list.splice(src.index, 1);
        if (dest.node === src.column && src.index < idx) idx--;
        dest.node.widgets.splice(Math.max(0, idx), 0, src.node);
      } else { src.list.splice(src.index, 1); insertSections([mkSectionWith(src.node)], t); }
      commit(src.node.id);
    } else if (p.kind === 'widget') {
      const w = mkWidget(p.type, p.settings);
      const dest = t.mode === 'col' && findNode(t.colId);
      if (dest) dest.node.widgets.splice(t.index, 0, w); else insertSections([mkSectionWith(w)], t);
      commit(w.id);
    } else if (p.kind === 'block' || p.kind === 'tpl') {
      const secs = p.kind === 'block' ? blockSections(p.id) : [reId(templates.find((x) => x.id === p.id).data)];
      insertSections(secs, t); commit(secs[0].id);
    }
  }

  function frameAction(act, el) {
    const host = el.closest('[data-tb-id]'); const hid = host && host.dataset.tbId;
    if (act === 'dup') duplicate(hid);
    else if (act === 'del') remove(hid);
    else if (act === 'sec-up') moveSection(hid, -1);
    else if (act === 'sec-down') moveSection(hid, 1);
    else if (act === 'select-sec' || act === 'select-col') select(hid);
    else if (act === 'save-tpl') saveTemplate('section', findNode(hid).node);
    else if (act === 'add-section-before') { const n = findNode(hid); const s = mkSection({}, [{ w: 100 }]); layout.sections.splice(n.index, 0, s); addTarget = s.columns[0].id; selId = null; commit(); sideTab = 'elements'; renderPanel(); }
    else if (act === 'add-here') { addTarget = hid; selId = null; markSelection(); sideTab = 'elements'; renderPanel(); }
    else if (act === 'new-section') { const s = el.closest('[data-tbe-zone]').querySelector('.tbe-structs'); s.hidden = !s.hidden; }
    else if (act === 'struct') {
      const widths = el.dataset.struct.split(',').map(Number);
      const s = mkSection({}, widths.map((w) => ({ w })));
      layout.sections.push(s); addTarget = s.columns[0].id; selId = null; commit(); sideTab = 'elements'; renderPanel();
      const secEl = fdoc.querySelector(`[data-tb-id="${s.id}"]`); if (secEl) secEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else if (act === 'open-blocks') { select(null); sideTab = 'blocks'; renderPanel(); }
  }

  // ---------- panel ----------
  function renderPanel() {
    const n = findNode(selId);
    if (n) return renderInspector(n);
    const tabs = [['elements', 'Elementos', 'plus'], ['blocks', 'Bloques', 'star'], ['page', 'Página', 'pages'], ['layers', 'Capas', 'layers']];
    panel.innerHTML = `<div class="tbp-tabs">${tabs.map(([k, l, i]) => `<button data-tab="${k}" class="${sideTab === k ? 'active' : ''}">${icon(i)}<span>${l}</span></button>`).join('')}</div>
      <div class="tbp-body">${{ elements: libElements, blocks: libBlocks, page: libPage, layers: libLayers }[sideTab]()}</div>`;
  }
  function libElements() {
    const target = findNode(addTarget); const anchor = findNode(insertAnchor);
    const note = target ? `<div class="tbp-note"><span>Añadiendo en la <b>columna seleccionada</b></span><button class="button-link" data-act="cancel-target">Cancelar</button></div>`
      : anchor ? `<div class="tbp-note"><span>Se añadirá después de <b>${esc(labelOf(anchor))}</b></span><button class="button-link" data-act="cancel-target">Al final</button></div>`
      : '<p class="tbp-hint">Arrastra un elemento al lienzo o haz clic para añadirlo al final.</p>';
    return `<input class="tbp-search" type="search" placeholder="Buscar elemento…" data-search aria-label="Buscar elemento">${note}
      ${TB_CATS.map(([c, label]) => `<div class="tbp-cat" data-cat="${c}"><h4>${label}</h4><div class="tbp-grid">${Object.entries(TBW).filter(([, d]) => d.cat === c).map(([type, d]) => `<button class="tbp-widget" draggable="true" data-widget="${type}" data-name="${esc(TB.LABELS[type].toLowerCase())}">${icon(d.icon)}<span>${TB.LABELS[type]}</span></button>`).join('')}</div></div>`).join('')}`;
  }
  function libBlocks() {
    const mine = templates.filter((t) => t.kind === 'section');
    const pages = templates.filter((t) => t.kind === 'page');
    return `<p class="tbp-hint">Haz clic para insertar un bloque o arrástralo al lugar exacto del lienzo.</p>
      ${mine.length ? `<h4 class="tbp-h">Mis secciones guardadas</h4><div class="tbp-blocks">${mine.map((t) => `<div class="tbp-block" draggable="true" data-tpl="${t.id}" role="button" tabindex="0">${tbThumb([t.data])}<div class="tbp-block-info"><b>${esc(t.name)}</b><small>${esc(t.author || '')}</small></div><button class="icon-btn sm" data-del-tpl="${t.id}" title="Borrar plantilla">${icon('trash')}</button></div>`).join('')}</div>` : ''}
      <h4 class="tbp-h">Bloques prediseñados</h4>
      <div class="tbp-blocks">${TB_BLOCKS.map((b) => `<div class="tbp-block" draggable="true" data-block="${b.id}" role="button" tabindex="0">${tbThumb(b.make())}<div class="tbp-block-info"><b>${b.name}</b><small>${b.desc}</small></div></div>`).join('')}</div>
      <h4 class="tbp-h">Páginas completas</h4>
      <div class="tbp-blocks">${[...pages.map((t) => ({ id: 'tpl:' + t.id, name: t.name, desc: 'Plantilla guardada', thumb: t.data.sections })), ...TB_PAGES.filter((pg) => pg.blocks.length).map((pg) => ({ id: pg.id, name: pg.name, desc: pg.desc, thumb: pg.blocks.flatMap(blockSections) }))]
        .map((pg) => `<div class="tbp-block" data-page-tpl="${pg.id}" role="button" tabindex="0">${tbThumb(pg.thumb)}<div class="tbp-block-info"><b>${esc(pg.name)}</b><small>${esc(pg.desc)}</small></div>${pg.id.startsWith('tpl:') ? `<button class="icon-btn sm" data-del-tpl="${pg.id.slice(4)}" title="Borrar plantilla">${icon('trash')}</button>` : ''}</div>`).join('')}</div>`;
  }
  function libPage() {
    const st = { publish: 'Publicada', future: 'Programada', draft: 'Borrador', pending: 'Pendiente', private: 'Privada' }[P.status] || 'Borrador';
    return `<div class="form-stack tbp-page">
      <label>Título de la página<input data-page="title" value="${esc(P.title)}" placeholder="Ej. Curso de diseño"></label>
      <label>Dirección<div class="tbp-slug"><span>/</span><input data-page="slug" value="${esc(P.slug)}" placeholder="se genera del título"></div></label>
      <div class="tbp-kv"><span>Estado</span><b>${st}</b></div>
      <label>Plantilla de la página<select data-page="template"><option value="full" ${layout.meta.template !== 'canvas' ? 'selected' : ''}>Con cabecera y pie del sitio</option><option value="canvas" ${layout.meta.template === 'canvas' ? 'selected' : ''}>Lienzo en blanco (sin cabecera ni pie)</option></select>
        <small>El lienzo en blanco es ideal para landings de campañas.</small></label>
      <label class="tbf-toggle"><input type="checkbox" data-page="showTitle" ${layout.meta.showTitle ? 'checked' : ''}><span></span>Mostrar el título encima del contenido</label>
      <div class="tbp-actions">
        ${P.link && P.id ? `<a class="button" href="${esc(P.link)}" target="_blank">${icon('external')}Ver página</a>` : ''}
        <button class="button" data-act="save-page-tpl">${icon('star')}Guardar como plantilla</button>
        <button class="button" data-act="export">${icon('download')}Exportar</button>
        <button class="button" data-act="import">${icon('upload')}Importar</button>
      </div>
      ${isPublished() ? '<button class="button-link" data-act="unpublish">Pasar a borrador</button>' : ''}
    </div>`;
  }
  function libLayers() {
    if (!layout.sections.length) return '<p class="tbp-hint">La página aún no tiene secciones.</p>';
    const preview = (w) => { const s = w.settings || {}; const t = String(s.text || s.title || s.label || s.name || s.html || s.items || '').replace(/<[^>]+>/g, ' ').trim(); return t ? `<small>${esc(t.slice(0, 32))}</small>` : ''; };
    return `<p class="tbp-hint">Haz clic para seleccionar. Usa las flechas para reordenar las secciones.</p><ul class="tbl">${layout.sections.map((s, i) => `<li><div class="tbl-row sec${selId === s.id ? ' active' : ''}"><button data-sel="${s.id}">${icon('section')}Sección ${i + 1}</button><span class="tbl-tools"><button class="icon-btn sm" data-sec-move="${s.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} title="Subir">${icon('up')}</button><button class="icon-btn sm" data-sec-move="${s.id}" data-dir="1" ${i === layout.sections.length - 1 ? 'disabled' : ''} title="Bajar">${icon('down')}</button></span></div>
      <ul>${s.columns.map((c, ci) => `<li><div class="tbl-row col${selId === c.id ? ' active' : ''}"><button data-sel="${c.id}">Columna ${ci + 1}</button></div><ul>${c.widgets.map((w) => `<li><div class="tbl-row w${selId === w.id ? ' active' : ''}"><button data-sel="${w.id}">${icon(TBW[w.type].icon)}${TB.LABELS[w.type]}${preview(w)}</button></div></li>`).join('')}</ul></li>`).join('')}</ul></li>`).join('')}</ul>`;
  }

  function fieldsFor(n) {
    if (n.kind === 'section') return SECTION_FIELDS;
    if (n.kind === 'column') return COLUMN_FIELDS;
    const d = TBW[n.node.type];
    return { content: d.content, style: d.style, advanced: advFields(true) };
  }
  function renderInspector(n) {
    const groups = fieldsFor(n);
    if (!groups[fieldTab] || !groups[fieldTab].length) fieldTab = 'content';
    const crumbs = [n.section && ['Sección', n.section.id], n.column && n.section.columns.length > 1 && ['Columna', n.column.id], n.kind === 'widget' && [labelOf(n), n.node.id]].filter(Boolean);
    const ico = n.kind === 'widget' ? TBW[n.node.type].icon : n.kind === 'section' ? 'section' : 'layers';
    panel.innerHTML = `<div class="tbi-head"><button class="icon-btn" data-act="deselect" title="Volver a los elementos (Esc)">${icon('left')}</button>
        <span class="tbi-ico">${icon(ico)}</span><div class="tbi-name"><small>Editando</small><b>${labelOf(n)}</b></div>
        <span class="tbi-actions"><button class="icon-btn sm" data-act="dup-sel" title="Duplicar (Ctrl+D)">${icon('copy')}</button><button class="icon-btn sm" data-act="del-sel" title="Eliminar (Supr)">${icon('trash')}</button></span></div>
      ${crumbs.length > 1 ? `<nav class="tbi-crumb">${crumbs.map(([l, cid], i) => `${i ? '<span>›</span>' : ''}<button data-sel="${cid}" class="${cid === n.node.id ? 'current' : ''}">${l}</button>`).join('')}</nav>` : ''}
      <div class="tbi-tabs">${[['content', 'Contenido'], ['style', 'Estilo'], ['advanced', 'Avanzado']].filter(([k]) => groups[k] && groups[k].length).map(([k, l]) => `<button data-ftab="${k}" class="${fieldTab === k ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="tbi-fields">${groups[fieldTab].map((f) => fieldHtml(f, n)).join('')}</div>`;
  }

  function fieldHtml(f, n) {
    const s = n.node.settings || {};
    const v = s[f.key];
    const wrap = (inner, label = true) => `<div class="tbf tbf-${f.type}" data-key="${f.key}">${label ? `<span class="tbf-label">${f.label}</span>` : ''}${inner}${f.hint ? `<small class="tbf-hint">${f.hint}</small>` : ''}</div>`;
    const val = v ?? '';
    switch (f.type) {
      case 'text': case 'url': return wrap(`<input type="text" data-f="${f.key}" value="${esc(val)}" placeholder="${esc(f.placeholder || '')}">`);
      case 'number': return wrap(`<input type="number" data-f="${f.key}" value="${esc(val)}">`);
      case 'textarea': return wrap(`<textarea data-f="${f.key}" rows="${f.rows || 4}">${esc(val)}</textarea>`);
      case 'code': return wrap(`<textarea class="tbf-code" data-f="${f.key}" rows="12" spellcheck="false">${esc(val)}</textarea>`);
      case 'richline': return wrap(`<div class="tbf-rich line" contenteditable="true" data-f="${f.key}">${val}</div><small class="tbf-hint">También puedes escribir directamente sobre la página.</small>`);
      case 'rich': return wrap(`<div class="tbf-rt-bar">${[['bold', '<b>B</b>', 'Negrita'], ['italic', '<i>I</i>', 'Cursiva'], ['underline', '<u>U</u>', 'Subrayado'], ['link', icon('link'), 'Enlace'], ['insertUnorderedList', icon('list'), 'Lista'], ['removeFormat', '⌫', 'Quitar formato']].map(([c, h, t]) => `<button type="button" data-cmd="${c}" title="${t}">${h}</button>`).join('')}</div><div class="tbf-rich" contenteditable="true" data-f="${f.key}">${val}</div>`);
      case 'select': return wrap(`<select data-f="${f.key}">${f.options.map(([k, l]) => `<option value="${esc(k)}" ${String(val) === String(k) ? 'selected' : ''}>${l}</option>`).join('')}</select>`);
      case 'align': return wrap(`<div class="tbf-seg">${[['left', 'Izquierda', '<path d="M21 6H3M15 12H3M17 18H3"/>'], ['center', 'Centro', '<path d="M21 6H3M17 12H7M19 18H5"/>'], ['right', 'Derecha', '<path d="M21 6H3M21 12H9M21 18H7"/>']].map(([k, l, p]) => `<button type="button" data-set="${f.key}" data-val="${k}" class="${(val || 'left') === k ? 'active' : ''}" title="${l}"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${p}</svg></button>`).join('')}</div>`);
      case 'range': {
        const fallback = f.key === 'pt' || f.key === 'pb' ? 80 : f.key === 'gap' ? 32 : f.min;
        return wrap(`<div class="tbf-range"><input type="range" min="${f.min}" max="${f.max}" value="${val === '' ? fallback : val}" data-f="${f.key}" data-num><input type="number" min="${f.min}" max="${f.max}" value="${esc(val)}" placeholder="${esc(f.placeholder || 'auto')}" data-f="${f.key}" data-num></div>`);
      }
      case 'color': return wrap(`<div class="tbf-color"><input type="color" data-f="${f.key}" value="${/^#[0-9a-f]{6}$/i.test(val) ? val : '#000000'}"><input type="text" data-f="${f.key}" value="${esc(val)}" placeholder="Por defecto"><button type="button" class="icon-btn sm" data-set="${f.key}" data-val="" title="Quitar color">${icon('close')}</button></div>
        <div class="tbf-swatches">${TB_BRAND.map((c) => `<button type="button" data-set="${f.key}" data-val="${c}" style="background:${c}" class="${String(val).toLowerCase() === c.toLowerCase() ? 'active' : ''}" title="${c}"></button>`).join('')}</div>`);
      case 'image': return wrap(`<div class="tbf-img">${val ? `<img src="${esc(val)}" alt="">` : '<div class="tbf-img-empty">Sin imagen</div>'}<div class="tbf-img-btns"><button type="button" class="button button-primary" data-pick="${f.key}">${val ? 'Cambiar' : 'Elegir imagen'}</button>${val ? `<button type="button" class="button-link delete" data-set="${f.key}" data-val="">Quitar</button>` : ''}</div></div><input type="text" data-f="${f.key}" value="${esc(val)}" placeholder="o pega una URL">`);
      case 'toggle': return wrap(`<label class="tbf-toggle"><input type="checkbox" data-f="${f.key}" ${v ? 'checked' : ''}><span></span>${f.label}</label>`, false);
      case 'icon': return wrap(`<div class="tbf-icon"><input type="text" data-f="${f.key}" value="${esc(val)}" maxlength="4"><div class="tbf-icons">${['🎓', '📚', '💡', '🚀', '⭐', '✅', '🧠', '🏆', '💬', '🎯', '🖥️', '⏱️', '✓', '→', '•', '★'].map((ic) => `<button type="button" data-set="${f.key}" data-val="${ic}">${ic}</button>`).join('')}</div></div>`);
      case 'struct': {
        const cur = n.node.columns.map((c) => Number(c.settings.width) || 0).join(',');
        return wrap(`<div class="tbf-structs">${STRUCTS.map((st) => `<button type="button" data-struct="${st.join(',')}" class="${st.join(',') === cur ? 'active' : ''}" title="${st.length} columna${st.length > 1 ? 's' : ''}">${st.map((w) => `<i style="flex:${w}"></i>`).join('')}</button>`).join('')}</div>`);
      }
      default: return '';
    }
  }
  function setSetting(key, value, source) {
    const n = findNode(selId); if (!n) return;
    n.node.settings = n.node.settings || {};
    n.node.settings[key] = value;
    $$(`.tbf[data-key="${key}"] [data-f]`, panel).forEach((el) => {
      if (el === source) return;
      if (el.type === 'checkbox') el.checked = !!value;
      else if (el.isContentEditable) { if (document.activeElement !== el) el.innerHTML = value; }
      else if (el.type === 'color') { if (/^#[0-9a-f]{6}$/i.test(value)) el.value = value; }
      else if (el.type === 'range') el.value = value === '' ? el.min : value;
      else el.value = value;
    });
    $$(`.tbf[data-key="${key}"] [data-set]`, panel).forEach((b) => b.classList.toggle('active', String(b.dataset.val).toLowerCase() === String(value).toLowerCase()));
    scheduleRender(); changed();
  }
  let rafId = 0;
  const scheduleRender = () => { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(renderCanvas); };
  function syncPanelField(nid, key, html) {
    if (nid !== selId) return;
    $$(`.tbf[data-key="${key}"] [data-f]`, panel).forEach((el) => { if (el.isContentEditable) el.innerHTML = html; else el.value = html; });
  }

  panel.addEventListener('input', (e) => {
    const pg = e.target.dataset.page;
    if (pg) {
      if (pg === 'title') { P.title = e.target.value; updateHeader(); if (layout.meta.showTitle) scheduleRender(); }
      else if (pg === 'slug') P.slug = e.target.value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9-]+/g, '-');
      else if (pg === 'showTitle') { layout.meta.showTitle = e.target.checked; renderCanvas(); }
      else if (pg === 'template') { layout.meta.template = e.target.value; loadFrame(); }
      changed(); return;
    }
    if (e.target.matches('[data-search]')) {
      const q = e.target.value.trim().toLowerCase();
      $$('.tbp-widget', panel).forEach((b) => (b.hidden = q && !b.dataset.name.includes(q)));
      $$('.tbp-cat', panel).forEach((c) => (c.hidden = !$$('.tbp-widget:not([hidden])', c).length));
      return;
    }
    const el = e.target.closest('[data-f]'); if (!el) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.isContentEditable) v = el.innerHTML === '<br>' ? '' : el.innerHTML;
    else if (el.hasAttribute('data-num') || el.type === 'number') v = el.value === '' ? '' : Number(el.value);
    else v = el.value;
    setSetting(el.dataset.f, v, el);
  });
  panel.addEventListener('mousedown', (e) => { if (e.target.closest('[data-cmd]')) e.preventDefault(); });
  panel.addEventListener('click', async (e) => {
    const t = e.target.closest('button, [data-block], [data-tpl], [data-page-tpl]'); if (!t) return;
    const n = findNode(selId);
    if (t.dataset.tab) { sideTab = t.dataset.tab; renderPanel(); }
    else if (t.dataset.ftab) { fieldTab = t.dataset.ftab; renderPanel(); }
    else if (t.dataset.sel) select(t.dataset.sel, { scroll: true });
    else if (t.dataset.secMove) { moveSection(t.dataset.secMove, Number(t.dataset.dir)); select(null); }
    else if (t.dataset.widget) addWidget(t.dataset.widget);
    else if (t.dataset.delTpl) {
      e.stopPropagation();
      if (!confirm('¿Borrar esta plantilla guardada?')) return;
      await api('DELETE', '/api/builder/templates/' + t.dataset.delTpl).catch(errToast);
      templates = templates.filter((x) => x.id !== t.dataset.delTpl); renderPanel();
    } else if (t.dataset.block) addBlock(blockSections(t.dataset.block));
    else if (t.dataset.tpl) addBlock([reId(templates.find((x) => x.id === t.dataset.tpl).data)]);
    else if (t.dataset.pageTpl) applyPageTemplate(t.dataset.pageTpl);
    else if (t.dataset.set !== undefined) setSetting(t.dataset.set, t.dataset.val);
    else if (t.dataset.pick) {
      const key = t.dataset.pick;
      openMediaModal({ title: 'Elegir imagen', button: 'Usar esta imagen', onSelect: (m) => { setSetting(key, m.url); if (key === 'src' && n && n.kind === 'widget' && !n.node.settings.alt) n.node.settings.alt = m.alt || ''; renderPanel(); } });
    } else if (t.dataset.struct) {
      setStructure(n.node, t.dataset.struct.split(',').map(Number)); commit(n.node.id);
    } else if (t.dataset.cmd) {
      const ed = $('.tbf-rich:not(.line)', panel); if (!ed) return;
      ed.focus();
      if (t.dataset.cmd === 'link') { const u = prompt('Dirección del enlace', 'https://'); if (u && u !== 'https://') document.execCommand('createLink', false, u); }
      else document.execCommand(t.dataset.cmd);
      setSetting(ed.dataset.f, ed.innerHTML, ed);
    } else if (t.dataset.act) headerAction(t.dataset.act);
  });
  panel.addEventListener('keydown', (e) => {
    const b = e.target.closest('[data-block], [data-tpl], [data-page-tpl]');
    if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); }
  });
  panel.addEventListener('dragstart', (e) => {
    const w = e.target.closest('[data-widget], [data-block], [data-tpl]'); if (!w) return;
    dragPayload = w.dataset.widget ? { kind: 'widget', type: w.dataset.widget } : w.dataset.block ? { kind: 'block', id: w.dataset.block } : { kind: 'tpl', id: w.dataset.tpl };
    e.dataTransfer.setData('text/plain', 'tb'); e.dataTransfer.effectAllowed = 'copy';
  });
  panel.addEventListener('dragend', () => { dragPayload = null; hideLine(); });

  function applyPageTemplate(pid) {
    const secs = pid.startsWith('tpl:') ? reId(templates.find((x) => x.id === pid.slice(4)).data).sections : TB_PAGES.find((p) => p.id === pid).blocks.flatMap(blockSections);
    if (layout.sections.length && !confirm('Esto reemplazará todo el contenido actual de la página. ¿Continuar?')) return;
    layout.sections = secs; selId = null; commit(null);
    if (fdoc) fdoc.defaultView.scrollTo(0, 0);
  }
  async function saveTemplate(kind, data) {
    const name = prompt(kind === 'page' ? 'Nombre para la plantilla de página' : 'Nombre para la sección guardada', kind === 'page' ? P.title || 'Mi página' : 'Mi sección');
    if (!name) return;
    try {
      const t = await api('POST', '/api/builder/templates', { name, kind, data: kind === 'page' ? { version: 1, meta: layout.meta, sections: layout.sections } : data });
      templates.unshift(t);
      toast(`Plantilla «${esc(name)}» guardada. La encontrarás en <b>Bloques</b>.`);
      if (!selId) renderPanel();
    } catch (err) { errToast(err); }
  }
  function choosePageTemplate() {
    const opts = [...TB_PAGES.map((p) => ({ id: p.id, name: p.name, desc: p.desc, thumb: p.blocks.flatMap(blockSections) })), ...templates.filter((t) => t.kind === 'page').map((t) => ({ id: 'tpl:' + t.id, name: t.name, desc: 'Plantilla guardada', thumb: t.data.sections }))];
    const m = openModal('¿Cómo quieres empezar?', `<p class="muted">Elige un diseño de partida. Podrás cambiar todo después.</p><div class="tb-start">${opts.map((o) => `<button class="tb-start-card" data-start="${o.id}">${o.thumb.length ? tbThumb(o.thumb) : '<div class="th th-blank">＋</div>'}<b>${esc(o.name)}</b><small>${esc(o.desc)}</small></button>`).join('')}</div>`, { wide: true });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-start]'); if (!b) return;
      m.close();
      if (b.dataset.start !== 'blank') applyPageTemplate(b.dataset.start);
      else if (layout.sections.length && confirm('¿Vaciar la página y empezar desde cero?')) { layout.sections = []; selId = null; commit(null); }
    });
  }

  // ---------- cabecera ----------
  function updateHeader() {
    $('.tb-title-text', root).textContent = P.title || 'Página sin título';
    $('.tb-status', root).textContent = { publish: 'Publicada', future: 'Programada', draft: 'Borrador', pending: 'Pendiente', private: 'Privada' }[P.status] || 'Borrador';
    const dirty = isDirty();
    $('.tb-save-state', root).textContent = saving ? 'Guardando…' : dirty ? 'Cambios sin guardar' : P.id ? 'Todo guardado' : '';
    $('.tb-save-state', root).classList.toggle('dirty', dirty);
    const draft = $('[data-act="save-draft"]', root);
    draft.hidden = isPublished(); draft.disabled = saving || (!dirty && !!P.id);
    const pub = $('[data-act="publish"]', root);
    pub.textContent = saving ? 'Guardando…' : isPublished() ? 'Actualizar' : can('publish') ? 'Publicar' : 'Enviar a revisión';
    pub.disabled = saving || (isPublished() && !dirty);
    $('[data-act="undo"]', root).disabled = hi <= 0 && JSON.stringify(layout) === hist[0];
    $('[data-act="redo"]', root).disabled = hi >= hist.length - 1;
  }
  async function save(status) {
    if (saving) return;
    saving = true; updateHeader();
    const body = { type: 'page', title: P.title || 'Página sin título', slug: P.slug, status, builder: layout };
    const before = P.status;
    try {
      const p = P.id ? await api('PUT', '/api/posts/' + P.id, body) : await api('POST', '/api/posts', body);
      const wasNew = !P.id;
      Object.assign(P, { id: p.id, status: p.status, slug: p.slug, link: p.link, title: p.title });
      if (wasNew) { history.replaceState(null, '', `#/builder/${p.id}`); lastHash = location.hash; }
      saved = snapshot();
      const view = ` <a href="${esc(p.link)}" target="_blank">Ver página</a>`;
      toast(p.status === 'publish' ? (before === 'publish' ? 'Página actualizada.' : '¡Página publicada!') + view : p.status === 'pending' ? 'Enviada a revisión.' : p.status === 'private' ? 'Página privada guardada.' + view : 'Borrador guardado.');
      if (!selId && sideTab === 'page') renderPanel();
    } catch (err) { errToast(err); }
    finally { saving = false; updateHeader(); }
  }
  function preview() {
    const f = document.createElement('form');
    f.method = 'post'; f.action = '/preview'; f.target = '_blank';
    for (const [k, v] of Object.entries({ title: P.title, type: 'page', builder: JSON.stringify(layout), id: P.id || 0 })) {
      const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.append(i);
    }
    document.body.append(f); f.submit(); f.remove();
  }
  function exportJson() {
    const blob = new Blob([JSON.stringify({ teducas_builder: 1, title: P.title, exported: new Date().toISOString(), layout }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = (P.slug || 'pagina') + '.teducas.json';
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('[data-import-file]', root).addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const l = data.layout || data;
      if (!l || !Array.isArray(l.sections)) throw new Error('El archivo no contiene un diseño de Teducas.');
      if (layout.sections.length && !confirm('El diseño importado reemplazará el contenido actual. ¿Continuar?')) return;
      layout = { version: 1, meta: { template: 'full', showTitle: false, ...(l.meta || {}) }, sections: l.sections.map(reId) };
      if (!P.title && data.title) P.title = data.title;
      selId = null; loadFrame(); changed(); renderPanel();
      toast('Diseño importado. Recuerda guardar la página.');
    } catch (err) { errToast(err.message.startsWith('Unexpected') ? new Error('El archivo no es un JSON válido.') : err); }
  });
  function headerAction(act) {
    $$('.dropdown-menu', root).forEach((d) => (d.hidden = act === 'more' ? !d.hidden : true));
    if (act === 'undo') undo();
    else if (act === 'redo') redo();
    else if (act === 'frame-theme' && fdoc) {
      // Vista previa del lienzo en el otro modo (no cambia la preferencia de los visitantes)
      const next = fdoc.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      fdoc.documentElement.dataset.theme = next;
      $('[data-act="frame-theme"]', root).innerHTML = icon(next === 'light' ? 'moon' : 'sun');
      toast(`Lienzo en modo ${next === 'light' ? 'claro' : 'oscuro'}`, 'info', 1500);
    }
    else if (act === 'page-tab') { select(null); sideTab = 'page'; renderPanel(); }
    else if (act === 'layers-tab') { select(null); sideTab = 'layers'; renderPanel(); }
    else if (act === 'preview') preview();
    else if (act === 'save-draft') save(P.status === 'pending' ? 'pending' : 'draft');
    else if (act === 'publish') save(isPublished() ? P.status : can('publish') ? 'publish' : 'pending');
    else if (act === 'unpublish') { if (confirm('¿Despublicar esta página? Dejará de verse en el sitio.')) save('draft'); }
    else if (act === 'view-page') { if (P.id && P.link) open(P.link, '_blank'); else toast('Guarda la página primero.', 'info'); }
    else if (act === 'save-page-tpl') saveTemplate('page');
    else if (act === 'choose-template') choosePageTemplate();
    else if (act === 'export') exportJson();
    else if (act === 'import') $('[data-import-file]', root).click();
    else if (act === 'deselect') { insertAnchor = selId; select(null); insertAnchor = insertAnchor || null; renderPanel(); }
    else if (act === 'dup-sel' && selId) duplicate(selId);
    else if (act === 'del-sel' && selId) remove(selId);
    else if (act === 'cancel-target') { addTarget = null; insertAnchor = null; renderPanel(); }
    else if (act === 'shortcuts') openModal('Atajos de teclado', `<table class="shortcuts">${[['Ctrl + S', 'Guardar'], ['Ctrl + Z', 'Deshacer'], ['Ctrl + Y', 'Rehacer'], ['Ctrl + D', 'Duplicar el elemento seleccionado'], ['Supr', 'Eliminar el elemento seleccionado'], ['Esc', 'Quitar la selección'], ['Intro', 'Terminar de editar un título']].map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table>`);
  }
  root.addEventListener('click', (e) => {
    const d = e.target.closest('[data-device]');
    if (d) { $$('[data-device]', root).forEach((b) => b.classList.toggle('active', b === d)); stage.dataset.device = d.dataset.device; return; }
    const a = e.target.closest('.tb-top [data-act]');
    if (a) headerAction(a.dataset.act);
    else if (!e.target.closest('.dropdown')) $$('.dropdown-menu', root).forEach((m) => (m.hidden = true));
  });

  const isField = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  function onKey(e) {
    const mod = e.ctrlKey || e.metaKey; const k = (e.key || '').toLowerCase();
    if (mod && k === 's') { e.preventDefault(); headerAction(isPublished() ? 'publish' : 'save-draft'); return; }
    if (isField(e.target)) return;
    if (document.querySelector('.modal-backdrop')) return;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k === 'y') { e.preventDefault(); redo(); }
    else if (mod && k === 'd' && selId) { e.preventDefault(); duplicate(selId); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { e.preventDefault(); remove(selId); }
    else if (e.key === 'Escape' && selId) select(null);
  }
  document.addEventListener('keydown', onKey);

  // ---------- inicio ----------
  renderPanel(); updateHeader(); loadFrame(); applyTheme();
  if (!layout.sections.length) setTimeout(choosePageTemplate, 300);
  return {
    isDirty,
    cleanup: () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('fullscreen'); },
  };
}
