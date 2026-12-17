# Teducas Studio — Evaluación de costes de creación y desarrollo

*Versión 0.3 · noviembre de 2026. Cifras orientativas: las horas son estimaciones de lo que costaría a un equipo construir este alcance, y los precios de terceros deben confirmarse en la web oficial de cada proveedor antes de presupuestar.*

## 1. Resumen

| Concepto | Importe estimado |
|---|---|
| Desarrollo del alcance actual (≈ 544 h) | 13 600 – 32 640 US$ según tarifa |
| Trabajo pendiente para producción (≈ 120 h) | 3 000 – 7 200 US$ |
| Imprevistos recomendados (15 %) | 2 500 – 6 000 US$ |
| **Coste de creación total** | **≈ 19 000 – 46 000 US$** |
| Operación mensual (1 sitio) | ≈ 20 – 60 US$/mes + comisiones de pago |
| Puesta en marcha de cada cliente adicional | ≈ 6 – 10 h (150 – 600 US$) + su alojamiento |

La horquilla depende sobre todo de la tarifa por hora: 25 US$/h (freelance en Latinoamérica), 40 US$/h (equipo pequeño) o 60 US$/h (agencia).

## 2. Coste de desarrollo por módulo (alcance entregado)

| Módulo | Contenido | Horas | 25 US$/h | 40 US$/h | 60 US$/h |
|---|---|---:|---:|---:|---:|
| Núcleo del gestor | Publicaciones, páginas, biblioteca, comentarios, equipo y roles, menús, ajustes, tema público, RSS | 120 | 3 000 | 4 800 | 7 200 |
| Identidad Teducas e interfaz | Diseño propio del panel, acceso, tema público, responsive | 40 | 1 000 | 1 600 | 2 400 |
| Constructor visual | Lienzo en vivo, arrastrar y soltar, 14 elementos, estilos, bloques y plantillas, deshacer, importar/exportar | 160 | 4 000 | 6 400 | 9 600 |
| Cursos y área del alumno | Cursos, lecciones (vídeo, texto, adjuntos), vistas previas, matrículas, progreso, registro, «Mi cuenta» | 80 | 2 000 | 3 200 | 4 800 |
| Pagos | Stripe Checkout, Square Payment Links, webhooks firmados, verificación al volver, pasarela de prueba, ventas | 50 | 1 250 | 2 000 | 3 000 |
| Seguridad | Tokens JWT con refresco y rotación, cifrado de secretos, HTTPS, cabeceras, límite de intentos | 40 | 1 000 | 1 600 | 2 400 |
| Validaciones | Pruebas automáticas de seguridad y pagos, prueba de carga, revisión de experiencia de uso | 30 | 750 | 1 200 | 1 800 |
| Documentación y despliegue | Guías, configuración del servidor, formación inicial | 24 | 600 | 960 | 1 440 |
| **Total** | | **544** | **13 600** | **21 760** | **32 640** |

## 3. Trabajo pendiente antes de abrir al público (≈ 120 h)

| Tarea | Horas | Por qué |
|---|---:|---|
| Correos transaccionales (recibo, bienvenida, recuperar contraseña) | 24 | Hoy no se envían correos; un alumno no puede recuperar su contraseña solo |
| Reembolsos y conciliación con Stripe/Square | 16 | Los reembolsos se hacen en el panel de la pasarela y no se reflejan solos en Teducas |
| Facturación e impuestos (IVA o equivalente) | 16 | Depende del país; Stripe Tax o configuración manual |
| Certificados de finalización en PDF | 12 | Los cursos prometen certificado y aún no se generan |
| Copias de seguridad automáticas y restauración probada | 8 | Base de datos y carpeta de archivos |
| Textos legales (términos, privacidad, cookies) y su integración | 8 | Obligatorios para vender |
| Prueba de pagos reales en modo test de Stripe y Square | 8 | Requiere las claves del cliente (ver el informe de validaciones) |
| Auditoría de accesibilidad y prueba con usuarios reales | 16 | La revisión actual es heurística |
| Auditoría de seguridad externa (pentest básico) | 12 | Recomendada antes de manejar pagos reales |

## 4. Costes de operación mensuales (un sitio)

| Concepto | Opción recomendada | Coste orientativo |
|---|---|---|
| Servidor | VPS de 2 vCPU y 2–4 GB (Hetzner, DigitalOcean, Vultr…) | 6 – 24 US$/mes |
| Dominio | .com o el del país | 10 – 20 US$/año |
| Certificado HTTPS | Let's Encrypt (con Caddy o Nginx) | Gratis |
| Copias de seguridad | Almacenamiento de objetos (S3, R2, B2) | 1 – 5 US$/mes |
| Correo transaccional | Resend, Postmark, Amazon SES | 0 – 15 US$/mes |
| Vídeo de los cursos | YouTube oculto (gratis) · Vimeo · Bunny Stream | 0 – 20 US$/mes |
| Monitorización | Uptime Kuma propio o un plan gratuito | 0 US$ |
| **Total** | | **≈ 20 – 60 US$/mes** |

El sistema no tiene licencias de pago: solo necesita Node.js y tres paquetes libres (Next.js, React y React DOM, licencia MIT).

## 5. Comisiones de las pasarelas (orientativas)

| Pasarela | Tarifa de referencia (EE. UU., tarjeta en línea) | Ejemplo: curso de 29,90 US$ |
|---|---|---|
| Stripe | 2,9 % + 0,30 US$ por cobro (+1,5 % tarjetas internacionales, +1 % conversión de moneda) | ≈ 1,17 US$ de comisión → recibes ≈ 28,73 US$ |
| Square | Similar en pagos en línea; Square ha revisado sus tarifas recientemente | Confirmar en squareup.com antes de fijar precios |

Las comisiones cambian según el país, el tipo de tarjeta y el volumen. Por eso conviene confirmarlas con la cuenta real del cliente.

## 6. Replicar el sistema para cada cliente

Como el constructor permite exportar páginas y guardar plantillas, cada cliente nuevo solo necesita:

1. Una instancia del servidor (o un subdominio en el mismo VPS): ≈ 1 h.
2. Marca: logotipo, colores y textos desde el Estudio de diseño: ≈ 1–2 h.
3. Importar las plantillas de página y adaptar el contenido: ≈ 2–4 h.
4. Conectar Stripe y/o Square con las claves del cliente y probar un pago: ≈ 1–2 h.
5. Formación de 1 hora al cliente.

**≈ 6–10 h por cliente.** Varios clientes pequeños pueden compartir un VPS de 4 GB.
