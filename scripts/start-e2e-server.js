/**
 * Servidor integrado temporal para pruebas E2E con Playwright.
 * Inicia el Backend con base de datos en memoria y sirve el Frontend estático en el puerto 4100.
 */
process.env.PORT = process.env.E2E_PORT || '4100';
process.env.DB_PATH = ':memory:';
process.env.SERVE_FRONTEND = 'true';
process.env.OTEL_ENABLED = 'false';
process.env.TZ = 'America/Mexico_City';

const { initDatabase } = require('../backend/src/db/database');
const { createApp } = require('../backend/src/app');
const { getCdmxTimestamp } = require('../backend/src/utils/time');

async function start() {
  await initDatabase(':memory:');
  const app = createApp({ serveFrontend: true });
  const port = Number(process.env.PORT);

  app.listen(port, '127.0.0.1', () => {
    console.log(`[E2E-SERVER] Activo en http://127.0.0.1:${port} (${getCdmxTimestamp()})`);
  });
}

start().catch((err) => {
  console.error('[E2E-SERVER] Error:', err);
  process.exit(1);
});
