/**
 * Instrumentación OpenTelemetry (OTLP/HTTP) y cliente de ingesta directa para OpenObserve.
 * Cumple con RF-04 (Logs, Métricas y Trazas Distribuidas) y RF-05 (Métricas de Infraestructura).
 */

const { trace, metrics, SpanStatusCode } = require('@opentelemetry/api');
const { NodeSDK } = require('@opentelemetry/sdk-node');
const { Resource } = require('@opentelemetry/resources');
const { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } = require('@opentelemetry/semantic-conventions');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-http');
const { OTLPLogExporter } = require('@opentelemetry/exporter-logs-otlp-http');
const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
const { BatchLogRecordProcessor } = require('@opentelemetry/sdk-logs');
const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express');
const { getCdmxIso, getCdmxTimestamp } = require('../utils/time');

let sdk = null;
let initialized = false;

const OPENOBSERVE_URL = (process.env.OPENOBSERVE_URL || 'http://openobserve:5080').replace(/\/$/, '');
const OPENOBSERVE_ORG = process.env.OPENOBSERVE_ORG || 'default';
const OPENOBSERVE_USER = process.env.OPENOBSERVE_USER || 'admin@uteq.edu.mx';
const OPENOBSERVE_PASSWORD = process.env.OPENOBSERVE_PASSWORD || 'Complexpass#123';
const OTEL_SERVICE_NAME = process.env.OTEL_SERVICE_NAME || 'uteq-users-backend';

function getAuthHeader() {
  const token = Buffer.from(`${OPENOBSERVE_USER}:${OPENOBSERVE_PASSWORD}`).toString('base64');
  return `Basic ${token}`;
}

function isTelemetryEnabled() {
  if (process.env.NODE_ENV === 'test' || process.env.OTEL_ENABLED === 'false') {
    return false;
  }
  return true;
}

function initTelemetry() {
  if (initialized || !isTelemetryEnabled()) {
    return;
  }
  initialized = true;

  const commonHeaders = {
    Authorization: getAuthHeader(),
    organization: OPENOBSERVE_ORG,
    'stream-name': 'default',
  };

  try {
    const resource = new Resource({
      [ATTR_SERVICE_NAME]: OTEL_SERVICE_NAME,
      [ATTR_SERVICE_VERSION]: '1.0.0',
      'deployment.environment': process.env.NODE_ENV || 'production',
    });

    const traceExporter = new OTLPTraceExporter({
      url: `${OPENOBSERVE_URL}/api/${OPENOBSERVE_ORG}/v1/traces`,
      headers: commonHeaders,
    });

    const metricExporter = new OTLPMetricExporter({
      url: `${OPENOBSERVE_URL}/api/${OPENOBSERVE_ORG}/v1/metrics`,
      headers: commonHeaders,
    });

    const logExporter = new OTLPLogExporter({
      url: `${OPENOBSERVE_URL}/api/${OPENOBSERVE_ORG}/v1/logs`,
      headers: commonHeaders,
    });

    sdk = new NodeSDK({
      resource,
      traceExporter,
      metricReader: new PeriodicExportingMetricReader({
        exporter: metricExporter,
        exportIntervalMillis: 15000,
      }),
      logRecordProcessor: new BatchLogRecordProcessor(logExporter),
      instrumentations: [
        new HttpInstrumentation({
          ignoreIncomingRequestHook: (req) => req.url === '/api/health',
        }),
        new ExpressInstrumentation(),
      ],
    });

    sdk.start();
    console.log(`[OTEL] OpenTelemetry iniciado -> ${OPENOBSERVE_URL}/api/${OPENOBSERVE_ORG}/v1/*`);
  } catch (err) {
    console.warn(`[OTEL] Advertencia al inicializar OpenTelemetry: ${err.message}`);
  }
}

async function shutdownTelemetry() {
  if (sdk) {
    try {
      await sdk.shutdown();
    } catch (_) {
      // ignore shutdown error
    }
  }
}

const tracer = trace.getTracer(OTEL_SERVICE_NAME, '1.0.0');
const meter = metrics.getMeter(OTEL_SERVICE_NAME, '1.0.0');

const httpRequestDuration = meter.createHistogram('http_server_request_duration_ms', {
  description: 'Tiempo de respuesta de endpoints HTTP en milisegundos',
  unit: 'ms',
});

const httpRequestsTotal = meter.createCounter('http_server_requests_total', {
  description: 'Volumen total de peticiones HTTP recibidas por endpoint y statusCode',
});

const httpErrorsTotal = meter.createCounter('http_server_errors_total', {
  description: 'Total de errores HTTP (4xx/5xx) por endpoint',
});

/**
 * Envuelve consultas a base de datos SQLite en un Span de OpenTelemetry
 * para trazas distribuidas de extremo a extremo.
 */
function withDbSpan(operation, sql, fn) {
  return tracer.startActiveSpan(`db.sqlite.${operation}`, (span) => {
    span.setAttribute('db.system', 'sqlite');
    span.setAttribute('db.operation', operation);
    span.setAttribute('db.statement', sql);
    try {
      const result = fn();
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.recordException(error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
      throw error;
    } finally {
      span.end();
    }
  });
}

/**
 * Envía registros JSON estructurados directamente a un stream de OpenObserve
 * vía API HTTP/JSON (/api/<org>/<stream>/_json). No bloquea el flujo principal.
 */
async function sendToOpenObserveStream(streamName, records) {
  if (!isTelemetryEnabled()) {
    return false;
  }
  const payload = Array.isArray(records) ? records : [records];
  const enriched = payload.map((item) => ({
    ...item,
    service: OTEL_SERVICE_NAME,
    timestamp_cdmx: item.timestamp_cdmx || getCdmxTimestamp(),
    timestamp_iso_cdmx: item.timestamp_iso_cdmx || getCdmxIso(),
  }));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const res = await fetch(`${OPENOBSERVE_URL}/api/${OPENOBSERVE_ORG}/${streamName}/_json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: getAuthHeader(),
      },
      body: JSON.stringify(enriched),
      signal: controller.signal,
    });
    return res.ok;
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function getActiveTraceId() {
  const activeSpan = trace.getActiveSpan();
  return activeSpan ? activeSpan.spanContext().traceId : null;
}

module.exports = {
  initTelemetry,
  shutdownTelemetry,
  tracer,
  meter,
  httpRequestDuration,
  httpRequestsTotal,
  httpErrorsTotal,
  withDbSpan,
  sendToOpenObserveStream,
  getActiveTraceId,
  isTelemetryEnabled,
};
