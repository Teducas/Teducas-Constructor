# Teducas Studio

Gestor de contenidos y cursos con la identidad de Teducas: constructor visual de páginas, cursos con venta mediante Stripe y Square, y API con tokens. **Sin dependencias**: solo Node.js 22.5 o superior (usa el SQLite integrado).

## Arrancar

```
npm start        # http://localhost:8080  (panel en /admin)
npm test         # pruebas automáticas de seguridad, permisos, cursos y pagos
npm run perf     # prueba de carga
npm run reset    # borra data/ y uploads/ (empezar de cero)
```

La primera vez aparece el instalador, donde creas tu usuario administrador. En local, la pantalla de acceso incluye además botones para entrar con cada rol de prueba.

## Qué incluye

- **Constructor visual** (Páginas → Nueva página): edición en vivo sobre el tema real, arrastrar y soltar, 14 elementos, estilos, bloques prediseñados, plantillas reutilizables, exportar/importar `.json` y vista móvil.
- **Cursos** (Cursos): lecciones con vídeo (YouTube, Vimeo o MP4), texto y material descargable; lecciones de vista previa gratis; alumnos, progreso e inscripción manual.
- **Ventas** con Stripe Checkout y Square Payment Links, confirmadas por webhooks firmados y por una verificación al volver del pago. Incluye una pasarela de prueba para ensayar sin cobrar.
- **Área del alumno**: registro, `/mi-cuenta`, catálogo `/cursos`, reproductor de lecciones.
- Además: publicaciones con editor de bloques, biblioteca, comentarios, equipo y roles, menús, Estudio de diseño y ajustes.

## Configuración (variables de entorno)

| Variable | Para qué |
|---|---|
| `PORT` | Puerto (8080 por defecto) |
| `TEDUCAS_SECRET` | Clave maestra de 32 bytes (64 caracteres hex) para cifrar secretos y firmar tokens. Si no se define, se crea `data/secret.key`. **Guárdala: sin ella no se pueden descifrar las claves de pago.** |
| `TLS_CERT` + `TLS_KEY` / `TLS_PFX` + `TLS_PASSPHRASE` | HTTPS nativo. `HTTP_REDIRECT_PORT` redirige de HTTP a HTTPS |
| `TRUST_PROXY=1` | Detrás de un proxy con HTTPS (Caddy, Nginx): respeta `X-Forwarded-Proto` |
| `PUBLIC_URL` | URL pública (para las direcciones de vuelta de los pagos) |
| `SQUARE_WEBHOOK_URL` | URL exacta registrada en Square, si difiere de `PUBLIC_URL/webhooks/square` |
| `TEDUCAS_DATA_DIR`, `TEDUCAS_UPLOAD_DIR` | Ubicación de la base de datos y de los archivos |

Recomendado en producción: Caddy delante (HTTPS automático con Let's Encrypt) y `TRUST_PROXY=1`.

## Pagos

En Configuración → Pagos, cada cliente conecta su cuenta de una de estas dos formas:

- **Con un clic:** botones «Conectar con Stripe» y «Conectar con Square» (Stripe Connect y Square OAuth). El cliente inicia sesión en la pasarela, autoriza y vuelve conectado, sin copiar claves ni configurar webhooks. Los tokens de Square se renuevan solos.
- **Con claves:** pega las claves de Stripe (`sk_…`, `whsec_…`) y/o de Square (token, Location ID, clave de firma) y registra las URL de webhook que se muestran.

**Desactiva la pasarela de prueba antes de abrir la tienda.**

Teducas **no cobra comisión** por las ventas: el cliente solo paga la tarifa de su proveedor (Stripe o Square), y el resto del importe va íntegro a su cuenta.

### Activar la conexión con un clic (una sola vez, credenciales de plataforma de Teducas)

| Variable | Qué es |
|---|---|
| `STRIPE_CONNECT_CLIENT_ID` | ID de la plataforma Stripe Connect (`ca_…`) |
| `STRIPE_PLATFORM_SECRET_KEY` | Clave secreta de la cuenta de plataforma de Teducas |
| `STRIPE_PLATFORM_WEBHOOK_SECRET` | Secreto del webhook de Connect (eventos de cuentas conectadas) |
| `SQUARE_APP_ID` / `SQUARE_APP_SECRET` | Aplicación OAuth en Square Developer |
| `SQUARE_ENVIRONMENT` | `sandbox` o `production` |
| `SQUARE_WEBHOOK_SIGNATURE_KEY` | Clave de firma del webhook de la aplicación |

Las URL de redirección y de webhook que hay que registrar en Stripe y en Square se muestran al final de Configuración → Pagos.

### Probar sin credenciales reales

```
npm run dev:simulado
```

Arranca Teducas junto a un **simulador local de Stripe y Square** (puerto 8090) que imita las pantallas de autorización y de pago. No cobra nada ni contacta con nadie.

## API con tokens

```
POST /api/auth/token    {"username": "...", "password": "..."}  → access_token (JWT, 15 min) + refresh_token (30 días)
POST /api/auth/refresh  {"refresh_token": "..."}                → nuevos tokens (rotación; reutilizar uno antiguo revoca la sesión)
POST /api/auth/revoke   {"refresh_token": "..."}
```

Luego envía `Authorization: Bearer <access_token>` a cualquier ruta `/api/...`.

## Documentación

- [docs/validaciones.md](docs/validaciones.md): seguridad, rendimiento, usabilidad y experiencia de usuario.
- [docs/evaluacion-costos.md](docs/evaluacion-costos.md): costes de creación, operación y replicación por cliente.

## Estructura

```
server.js            Servidor HTTP/HTTPS, rutas, API, sesiones y tokens
lib/db.js            Esquema SQLite y migraciones
lib/security.js      Cifrado AES-GCM, JWT, límite de intentos y cabeceras de seguridad
lib/payments.js      Stripe, Square y pasarela de prueba
lib/courses.js       Cursos: API, páginas públicas, compra y webhooks
lib/theme.js         Tema público
public/              Panel (admin, editor, constructor, cursos) y estilos
tests/               Pruebas automáticas y prueba de carga
```
