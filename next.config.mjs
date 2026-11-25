// Configuración de Next.js. Las vistas de React se sirven a través de server.js (servidor propio),
// que comparte con ellas la lógica de negocio (base de datos, pagos, seguridad).
/** @type {import('next').NextConfig} */
const config = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // La carpeta public/ contiene los recursos del panel anterior; los sirve server.js en /assets
};
export default config;
