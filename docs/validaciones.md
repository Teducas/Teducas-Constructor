# Teducas Studio — Informe de validaciones

*Fecha: 25 de noviembre de 2026 · Node.js 26 en Windows 11 · versión 0.3.0*

Cómo repetir las pruebas:

```
npm test      # 15 pruebas automáticas de seguridad, permisos, cursos y pagos
npm run perf  # prueba de carga (25 conexiones simultáneas, 6 s por escenario)
```

Ambas arrancan un servidor aislado con una base de datos temporal: no tocan los datos reales.

## 1. Estado de los seis objetivos

| # | Objetivo | Estado | Cómo se ha comprobado |
|---|---|---|---|
| 1 | Editor visual para crear y modificar páginas | ✅ Hecho | Probado en el navegador: plantilla → edición directa → estilos → arrastrar → deshacer → publicar → móvil |
| 2 | Integración con Stripe y Square | ✅ Hecha, ⚠️ falta la prueba con claves reales | Firma de webhooks, importes, duplicados y cifrado de claves cubiertos por pruebas automáticas. Flujo completo probado con la pasarela de prueba. **Falta un pago real en modo test con las claves del cliente.** |
| 3 | Cargar y gestionar cursos | ✅ Hecho | Probado en el navegador (crear curso, lecciones, vista previa, compra, lección privada, progreso) y con pruebas automáticas |
| 4 | Comunicación cifrada y autenticación por tokens | ✅ Hecho | HTTPS con TLS 1.3 verificado; JWT con refresco y rotación cubierto por pruebas |
| 5 | Evaluación de costes | ✅ Hecha | `docs/evaluacion-costos.md` |
| 6 | Validaciones de seguridad, rendimiento, usabilidad y experiencia de usuario | ✅ Hechas, ⚠️ la de usabilidad es heurística | Este documento |

## 2. Seguridad

| Control | Implementación | Validado por |
|---|---|---|
| Comunicación cifrada | HTTPS nativo (TLS ≥ 1.2; verificado con TLS 1.3 y AES-256-GCM) o detrás de un proxy (Caddy/Nginx) con `TRUST_PROXY=1`. HSTS de 1 año cuando hay HTTPS | Prueba manual con certificado temporal |
| Autenticación por tokens | `POST /api/auth/token` emite un JWT HS256 de 15 min y un token de refresco opaco de 30 días. Rotación en cada uso; si se reutiliza uno ya rotado se revoca toda la familia. `POST /api/auth/revoke` | Prueba «autenticación con tokens» |
| Tokens manipulados | Se rechazan firmas alteradas, `alg: none`, caducados y con emisor distinto. Comparaciones en tiempo constante | Misma prueba |
| Sesiones del panel | Cookie `HttpOnly`, `SameSite=Lax` y `Secure` con HTTPS (prefijo `__Host-`). En la base de datos solo se guarda el hash SHA-256 | Prueba «la cookie de sesión…» |
| CSRF | Peticiones con cookie que modifican datos exigen la cabecera `X-Prensa`; formularios públicos protegidos por `SameSite=Lax` | Prueba «la API exige sesión y cabecera anti-CSRF» |
| Fuerza bruta | 5 intentos fallidos por IP y usuario cada 15 min (acceso y API); 5 registros por IP y hora | Prueba «bloqueo por fuerza bruta» |
| Contraseñas | scrypt con sal aleatoria | Revisión de código |
| Secretos de pago | Cifrados en reposo con AES-256-GCM; clave maestra en `TEDUCAS_SECRET` o `data/secret.key`. Nunca se devuelven al panel | Prueba «los secretos… se guardan cifrados» |
| Webhooks | Stripe: HMAC-SHA256 con tolerancia de 5 min (anti-repetición). Square: HMAC-SHA256 sobre URL + cuerpo. Se descartan eventos duplicados y se rechazan importes distintos | Pruebas de webhooks de Stripe y Square |
| Importes | El precio sale siempre de la base de datos, nunca del navegador; al volver de la pasarela se vuelve a consultar el pago | Revisión de código y pruebas |
| XSS | Comentarios escapados; HTML de autores y colaboradores saneado; URLs `javascript:` bloqueadas; CSP restrictiva (`object-src 'none'`, `frame-ancestors 'self'`…) | Prueba «los comentarios y el contenido de colaboradores se limpian» |
| Control de acceso | Permisos por rol en cada ruta de la API; las lecciones privadas solo las ven los alumnos inscritos | Pruebas de permisos y de acceso a lecciones |
| Recorrido de rutas | Los archivos estáticos no pueden salir de su carpeta | Prueba «path traversal» |
| Cabeceras | CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP` | Prueba «cabeceras de seguridad» |

**Resultado de `npm test`: 15 de 15 pruebas superadas.**

### Riesgos pendientes

- La CSP permite scripts en línea (`'unsafe-inline'`) por el tema y el elemento HTML del constructor. Mejora futura: usar *nonces*.
- El límite de intentos vive en memoria: se reinicia si se reinicia el servidor y no se comparte entre varias instancias.
- No hay verificación del correo al registrarse ni recuperación de contraseña (requiere el servicio de correo; ver los costes).
- Falta una auditoría de seguridad externa antes de procesar pagos reales.

## 3. Rendimiento

Prueba de carga (`npm run perf`) en un portátil Windows, 25 conexiones simultáneas, compresión activada:

| Escenario | Peticiones/s | p50 | p95 | p99 | Errores |
|---|---:|---:|---:|---:|---:|
| Portada (HTML, React) | 169 | 136,3 ms | 240,4 ms | 331,0 ms | 0 |
| Catálogo de cursos (React) | 216 | 113,2 ms | 137,6 ms | 162,5 ms | 0 |
| Ficha de curso (12 lecciones, React) | 193 | 127,9 ms | 147,5 ms | 157,7 ms | 0 |
| CSS estático (comprimido) | 7 649 | 3,3 ms | 3,5 ms | 5,2 ms | 0 |
| API autenticada con JWT | 4 232 | 5,7 ms | 6,2 ms | 19,2 ms | 0 |

Medido el 17/12/2026 tras la migración a Next.js. Antes, con HTML generado a mano, la portada daba 903 peticiones/s (p95 40 ms): renderizar con React en el servidor cuesta unas 5 veces más por página. Mejora futura si hace falta: caché de las páginas públicas (ISR de Next.js).

Optimizaciones aplicadas: compresión Brotli/gzip, `ETag` y respuestas 304, caché en memoria de los recursos comprimidos, imágenes con `loading="lazy"`, SQLite en modo WAL con índices, y el HTML del constructor se genera al guardar y no en cada visita.

**Conclusión:** a unas 170–200 páginas/s (más de 14 millones al día), un solo proceso aguanta con holgura el tráfico de una academia pequeña o mediana (varios miles de visitas al día). Los vídeos deben alojarse fuera (YouTube, Vimeo, Bunny) para no cargar el servidor.

## 4. Usabilidad y experiencia de usuario

Revisión heurística recorriendo los flujos reales en el navegador (no es una prueba con usuarios):

| Flujo | Resultado | Observaciones |
|---|---|---|
| Instalación inicial | ✅ | Un único formulario; acaba en el panel con «Primeros pasos» |
| Crear una página con el constructor | ✅ | Plantillas de inicio con miniaturas; edición directa sobre la página; deshacer; vista móvil |
| Crear un curso y sus lecciones | ✅ | Tras crear el curso se abre directamente la pestaña de lecciones; vistas previas marcadas con claridad |
| Registro y compra del alumno | ✅ | Al registrarse vuelve al curso; el pago confirma con «¡Ya tienes acceso!» y un botón para empezar |
| Ver una lección | ✅ | Temario lateral con progreso, navegación anterior/siguiente y «Marcar como completada» |
| Configurar pagos | ✅ | URLs de webhook para copiar, botón «Probar conexión» y claves ocultas tras guardarlas |
| Móvil | ✅ | Columnas apiladas, menú plegable, botones a ancho completo |

Mejoras aplicadas durante la revisión: la barra flotante de los alumnos dice «Mi cuenta» en lugar de «Panel»; al soltar un elemento cerca de una columna entra en ella en lugar de crear otra sección; la tarjeta destacada sin imagen ya no deja un hueco.

Accesibilidad: etiquetas en todos los campos, foco visible, `aria-label` en los botones de solo icono, contraste alto (amarillo #FCB606 sobre negro), y `prefers-reduced-motion` respetado en las animaciones. **Pendiente:** auditoría con lector de pantalla y prueba con 3–5 usuarios reales.

## 5. Antes de pasar a producción

1. Poner una `TEDUCAS_SECRET` propia y guardarla de forma segura: si se pierde, no se podrán descifrar las claves de pago guardadas.
2. Servir con HTTPS: Caddy delante con `TRUST_PROXY=1`, o `TLS_CERT`/`TLS_KEY` directamente.
3. Conectar Stripe y Square en **modo test**, hacer un pago con la tarjeta de prueba de cada uno y comprobar que llega el webhook.
4. **Desactivar la pasarela de prueba** en Configuración → Pagos.
5. Programar copias de seguridad de `data/` y `uploads/`.
