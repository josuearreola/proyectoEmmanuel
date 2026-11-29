require('dotenv').config();

// Inicializar OpenTelemetry antes de cargar Express y rutas para auto-instrumentación
const { initTelemetry, shutdownTelemetry } = require('./telemetry/otel');
initTelemetry();

const { createApp } = require('./app');
const { initDatabase, closeDatabase } = require('./db/database');
const { startHostMetricsCollector, stopHostMetricsCollector } = require('./telemetry/hostMetrics');
const { getCdmxTimestamp } = require('./utils/time');

const PORT = Number(process.env.PORT || 4000);

async function bootstrap() {
  await initDatabase();
  const app = createApp({ serveFrontend: process.env.SERVE_FRONTEND === 'true' });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SERVER] Backend UTEQ escuchando en http://0.0.0.0:${PORT} (${getCdmxTimestamp()})`);
    startHostMetricsCollector();
  });

  const gracefulShutdown = async () => {
    console.log('[SERVER] Apagando servidor limpiamente...');
    stopHostMetricsCollector();
    closeDatabase();
    await shutdownTelemetry();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

bootstrap().catch((err) => {
  console.error('[SERVER] Error crítico al iniciar:', err);
  process.exit(1);
});
