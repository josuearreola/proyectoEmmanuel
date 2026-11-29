const express = require('express');
const cors = require('cors');
const path = require('path');
const telemetryMiddleware = require('./middleware/telemetryMiddleware');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const { getLatestHostMetrics } = require('./telemetry/hostMetrics');
const { getCdmxTimestamp, getCdmxIso } = require('./utils/time');
const { sendToOpenObserveStream } = require('./telemetry/otel');

function createApp(options = {}) {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(telemetryMiddleware);

  // Healthcheck del backend
  app.get('/api/health', (req, res) => {
    return res.status(200).json({
      status: 'ok',
      service: process.env.OTEL_SERVICE_NAME || 'uteq-users-backend',
      timezone: 'America/Mexico_City',
      timestamp_cdmx: getCdmxTimestamp(),
      timestamp_iso_cdmx: getCdmxIso(),
    });
  });

  // Métricas en tiempo real del servidor (RAM, CPU, Ancho de Banda, Temperatura °C)
  app.get('/api/metrics/host', (req, res) => {
    const metrics = getLatestHostMetrics();
    return res.status(200).json(metrics);
  });

  // Rutas principales del sistema (Login, Register, CRUD Users)
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);

  // Opcional: servir frontend estático cuando se ejecuta en modo E2E / desarrollo local sin Docker
  if (options.serveFrontend || process.env.SERVE_FRONTEND === 'true') {
    const frontendDir = path.join(__dirname, '../../frontend');
    app.use(express.static(frontendDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return res.sendFile(path.join(frontendDir, 'index.html'));
    });
  }

  // Manejo de rutas API no encontradas
  app.use('/api/*', (req, res) => {
    return res.status(404).json({
      error: `Endpoint no encontrado: ${req.method} ${req.originalUrl}`,
      timestamp_cdmx: getCdmxTimestamp(),
    });
  });

  // Manejador global de errores (emite traza/log a OpenObserve)
  app.use((err, req, res, _next) => {
    const errorRecord = {
      level: 'ERROR',
      message: err.message,
      stack: err.stack,
      api: `${req.method} ${req.originalUrl}`,
      status_code: 500,
      timestamp_cdmx: getCdmxTimestamp(),
    };
    sendToOpenObserveStream('app_errors', errorRecord);
    return res.status(500).json({
      error: 'Error interno del servidor.',
      timestamp_cdmx: getCdmxTimestamp(),
    });
  });

  return app;
}

module.exports = { createApp };
