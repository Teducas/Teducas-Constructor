'use strict';
// Prueba en local la conexión con un clic tal como la verán los clientes:
//  · Simulador de Stripe y Square (8090) con credenciales de plataforma FICTICIAS
//  · Servicio central Teducas Connect (8081): el único que tiene esas credenciales
//  · Tu web (8080): sin ninguna clave; «Conectar con Stripe/Square» pasa por el servicio central
// Uso: npm run dev:simulado
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { start } = require('./pasarelas-simuladas');

const SIM = 'http://localhost:8090';
const HUB = 'http://localhost:8081';
const STRIPE_WHSEC = 'whsec_simulado_local';
const node = (env) => spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'server.js')], { stdio: 'inherit', env: { ...process.env, ...env } });

(async () => {
  await start({ port: 8090, site: HUB, stripeSecret: 'sk_test_simulado_plataforma', stripeWebhookSecret: STRIPE_WHSEC });
  console.log('Simulador de Stripe y Square → ' + SIM);
  const hub = node({
    PORT: '8081', PUBLIC_URL: HUB, TEDUCAS_DATA_DIR: path.join(__dirname, '..', 'data', 'connect-simulado'),
    STRIPE_API_BASE: SIM, STRIPE_CONNECT_BASE: SIM, SQUARE_API_BASE: SIM,
    STRIPE_CONNECT_CLIENT_ID: 'ca_simulado', STRIPE_PLATFORM_SECRET_KEY: 'sk_test_simulado_plataforma', STRIPE_PLATFORM_WEBHOOK_SECRET: STRIPE_WHSEC,
    SQUARE_APP_ID: 'sq0idp-simulado', SQUARE_APP_SECRET: 'sq0csp-simulado', SQUARE_ENVIRONMENT: 'sandbox',
  });
  // El servicio central es un Teducas normal: se instala solo (nadie entra en su panel)
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(HUB + '/install', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ blogname: 'Teducas Connect', login: 'connect', email: 'connect@example.test', password: crypto.randomBytes(18).toString('base64url') }) });
      break;
    } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  console.log('Teducas Connect (servicio central) → ' + HUB);
  const site = node({
    TEDUCAS_CONNECT_URL: HUB, SQUARE_API_BASE: SIM,
    STRIPE_CONNECT_CLIENT_ID: '', STRIPE_PLATFORM_SECRET_KEY: '', STRIPE_PLATFORM_WEBHOOK_SECRET: '', SQUARE_APP_ID: '', SQUARE_APP_SECRET: '',
  });
  const stop = () => { site.kill(); hub.kill(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  site.on('exit', (code) => { hub.kill(); process.exit(code || 0); });
})();
