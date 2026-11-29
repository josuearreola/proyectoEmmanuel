/**
 * Middleware de telemetría HTTP para OpenTelemetry y OpenObserve.
 * Registra en cada petición:
 *   - T.R. (response_time_ms)
 *   - StatusCode (status_code)
 *   - API (method + endpoint, p. ej. "POST /api/auth/login")
 *   - Timestamp en horario CDMX (America/Mexico_City)
 */

const {
  httpRequestDuration,
  httpRequestsTotal,
  httpErrorsTotal,
  sendToOpenObserveStream,
  getActiveTraceId,
} = require('../telemetry/otel');
const { trackAppTraffic } = require('../telemetry/hostMetrics');
const { getCdmxIso, getCdmxTimestamp } = require('../utils/time');

function telemetryMiddleware(req, res, next) {
  const startHr = process.hrtime.bigint();
  const reqBytes = Number(req.headers['content-length'] || 0) + (req.originalUrl ? req.originalUrl.length : 0);

  // Interceptar envío de respuesta para inyectar headers de observabilidad antes de cerrar
  const originalSend = res.send.bind(res);
  let resBytes = 0;

  res.send = function patchedSend(body) {
    const elapsedMs = Number(process.hrtime.bigint() - startHr) / 1e6;
    const trMs = Number(elapsedMs.toFixed(2));
    const cdmxTs = getCdmxTimestamp();

    if (!res.headersSent) {
      res.setHeader('X-Response-Time-Ms', String(trMs));
      res.setHeader('X-Timestamp-CDMX', cdmxTs);
      const traceId = getActiveTraceId();
      if (traceId) {
        res.setHeader('X-Trace-Id', traceId);
      }
    }

    if (body) {
      resBytes = Buffer.isBuffer(body) ? body.length : Buffer.byteLength(String(body));
    }
    return originalSend(body);
  };

  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startHr) / 1e6;
    const trMs = Number(elapsedMs.toFixed(2));
    const statusCode = res.statusCode;
    const method = req.method;
    const endpoint = req.originalUrl.split('?')[0];
    const apiLabel = `${method} ${endpoint}`;
    const timestampCdmx = getCdmxTimestamp();
    const timestampIso = getCdmxIso();

    trackAppTraffic(reqBytes, resBytes);

    const metricAttrs = {
      'http.method': method,
      'http.route': endpoint,
      'http.status_code': statusCode,
      api: apiLabel,
    };

    httpRequestDuration.record(trMs, metricAttrs);
    httpRequestsTotal.add(1, metricAttrs);
    if (statusCode >= 400) {
      httpErrorsTotal.add(1, metricAttrs);
    }

    const logRecord = {
      level: statusCode >= 500 ? 'ERROR' : statusCode >= 400 ? 'WARN' : 'INFO',
      tr_ms: trMs,
      T_R: `${trMs} ms`,
      status_code: statusCode,
      StatusCode: statusCode,
      method,
      endpoint,
      api: apiLabel,
      API: apiLabel,
      timestamp_cdmx: timestampCdmx,
      timestamp_iso_cdmx: timestampIso,
      trace_id: getActiveTraceId() || 'local',
      ip: req.ip || req.socket?.remoteAddress || 'unknown',
    };

    if (process.env.NODE_ENV !== 'test') {
      console.log(
        `[${timestampCdmx}] [T.R: ${trMs}ms] [StatusCode: ${statusCode}] [API: ${apiLabel}]`
      );
      sendToOpenObserveStream('app_endpoints', logRecord);
    }
  });

  next();
}

module.exports = telemetryMiddleware;
