'use strict';
// Arranca Teducas (puerto 8080) junto con el simulador de Stripe y Square (puerto 8090),
// con credenciales de plataforma FICTICIAS, para probar «Conectar con Stripe/Square» y las compras en local.
// Uso: npm run dev:simulado
const path = require('path');
const { spawn } = require('child_process');
const { start } = require('./pasarelas-simuladas');

const SIM = 'http://localhost:8090';
const STRIPE_WHSEC = 'whsec_simulado_local';
(async () => {
  await start({ port: 8090, site: 'http://localhost:8080', stripeSecret: 'sk_test_simulado_plataforma', stripeWebhookSecret: STRIPE_WHSEC });
  console.log('Simulador de Stripe y Square → ' + SIM);
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'server.js')], {
    stdio: 'inherit',
    env: {
      ...process.env,
      STRIPE_API_BASE: SIM, STRIPE_CONNECT_BASE: SIM, SQUARE_API_BASE: SIM,
      STRIPE_CONNECT_CLIENT_ID: 'ca_simulado', STRIPE_PLATFORM_SECRET_KEY: 'sk_test_simulado_plataforma', STRIPE_PLATFORM_WEBHOOK_SECRET: STRIPE_WHSEC,
      SQUARE_APP_ID: 'sq0idp-simulado', SQUARE_APP_SECRET: 'sq0csp-simulado', SQUARE_ENVIRONMENT: 'sandbox',
    },
  });
  const stop = () => { child.kill(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  child.on('exit', (code) => process.exit(code || 0));
})();
