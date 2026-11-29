const fs = require('fs');
const path = require('path');
const { getCdmxTimestamp } = require('../../backend/src/utils/time');

const LOG_DIR = path.join(process.cwd(), 'reports/logs');
const SCREENSHOTS_DIR = path.join(process.cwd(), 'reports/screenshots');
const ENDPOINTS_FILE = path.join(LOG_DIR, 'playwright-endpoints.ndjson');

function ensureDirs() {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
  if (!fs.existsSync(SCREENSHOTS_DIR)) fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

/**
 * Intercepta todas las respuestas HTTP hacia /api/* ejecutadas desde el navegador
 * y registra T.R., StatusCode, API y Timestamp en horario CDMX.
 */
function attachApiTelemetry(page, testName) {
  ensureDirs();
  const reqTimings = new Map();

  page.on('request', (req) => {
    if (req.url().includes('/api/')) {
      reqTimings.set(req, process.hrtime.bigint());
    }
  });

  page.on('response', async (res) => {
    const url = res.url();
    if (!url.includes('/api/')) return;

    const req = res.request();
    const start = reqTimings.get(req);
    const measuredMs = start ? Number((Number(process.hrtime.bigint() - start) / 1e6).toFixed(2)) : 0;
    const headers = res.headers();
    const trMs = headers['x-response-time-ms'] ? Number(headers['x-response-time-ms']) : measuredMs;
    const timestampCdmx = headers['x-timestamp-cdmx'] || getCdmxTimestamp();

    const parsedUrl = new URL(url);
    const endpoint = parsedUrl.pathname + (parsedUrl.search || '');
    const method = req.method().toUpperCase();

    const record = {
      source: 'Playwright (E2E)',
      test: testName,
      tr_ms: trMs,
      tr_display: `${trMs} ms`,
      status_code: res.status(),
      method,
      endpoint,
      api: `${method} ${endpoint}`,
      timestamp_cdmx: timestampCdmx,
    };

    fs.appendFileSync(ENDPOINTS_FILE, JSON.stringify(record) + '\n', 'utf8');
  });
}

async function captureEvidence(page, testInfo, fileName, title) {
  ensureDirs();
  const fullPath = path.join(SCREENSHOTS_DIR, fileName);
  await page.screenshot({ path: fullPath, fullPage: false });
  await testInfo.attach(title, { path: fullPath, contentType: 'image/png' });
}

async function loginAsAdmin(page) {
  await page.goto('/');
  await page.getByTestId('login-email').fill('admin@uteq.edu.mx');
  await page.getByTestId('login-password').fill('Admin123!');
  await page.getByTestId('login-submit').click();
  await page.getByTestId('dashboard-view').waitFor({ state: 'visible' });
}

module.exports = {
  attachApiTelemetry,
  captureEvidence,
  loginAsAdmin,
  SCREENSHOTS_DIR,
};
