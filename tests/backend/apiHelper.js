const fs = require('fs');
const path = require('path');
const { getCdmxTimestamp } = require('../../backend/src/utils/time');

const LOG_DIR = path.join(__dirname, '../../reports/logs');
const ENDPOINTS_FILE = path.join(LOG_DIR, 'jest-endpoints.ndjson');

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

/**
 * Envuelve peticiones Supertest para registrar automáticamente:
 *   T.R. (ms), StatusCode, API (GET/POST/PUT/DELETE + ruta) y Timestamp CDMX.
 */
async function trackedRequest(requestBuilder, method, endpoint, testName = '') {
  const start = process.hrtime.bigint();
  const res = await requestBuilder;
  const elapsedMs = Number((Number(process.hrtime.bigint() - start) / 1e6).toFixed(2));
  const headerTr = res.headers['x-response-time-ms'] ? Number(res.headers['x-response-time-ms']) : elapsedMs;
  const timestampCdmx = res.headers['x-timestamp-cdmx'] || getCdmxTimestamp();

  const record = {
    source: 'Jest (Backend)',
    test: testName,
    tr_ms: headerTr,
    tr_display: `${headerTr} ms`,
    status_code: res.status,
    method: method.toUpperCase(),
    endpoint,
    api: `${method.toUpperCase()} ${endpoint}`,
    timestamp_cdmx: timestampCdmx,
  };

  ensureLogDir();
  fs.appendFileSync(ENDPOINTS_FILE, JSON.stringify(record) + '\n', 'utf8');
  return res;
}

module.exports = {
  trackedRequest,
  ENDPOINTS_FILE,
};
