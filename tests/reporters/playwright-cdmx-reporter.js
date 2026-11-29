/**
 * Reportero personalizado de Playwright con horario CDMX, descripciones por prueba,
 * capturas asociadas y tabla de endpoints (T.R., StatusCode, API, Timestamp CDMX).
 * Genera:
 *  - reports/playwright-results.json
 *  - reports/playwright-report-expanded.html (todas las pruebas desplegadas)
 *  - reports/logs/playwright-execution.log
 */

const fs = require('fs');
const path = require('path');
const { getCdmxTimestamp, getCdmxIso } = require('../../backend/src/utils/time');

class PlaywrightCdmxReporter {
  constructor() {
    this.reportsDir = path.join(process.cwd(), 'reports');
    this.logsDir = path.join(this.reportsDir, 'logs');
    this.endpointsFile = path.join(this.logsDir, 'playwright-endpoints.ndjson');
    this.tests = [];
    this.startTime = Date.now();
  }

  onBegin(config) {
    this.startTime = Date.now();
    this.workers = config.workers;
    if (!fs.existsSync(this.logsDir)) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }
    if (fs.existsSync(this.endpointsFile)) {
      fs.unlinkSync(this.endpointsFile);
    }
  }

  onTestEnd(test, result) {
    const descAnnotation = test.annotations.find((a) => a.type === 'description');
    const description =
      descAnnotation?.description ||
      `Prueba E2E que verifica el flujo "${test.title}" en el navegador Chromium.`;

    const screenshots = (result.attachments || [])
      .filter((a) => a.contentType === 'image/png' && a.path)
      .map((a) => ({
        name: a.name,
        path: path.relative(process.cwd(), a.path).replace(/\\/g, '/'),
      }));

    const titlePath = test.titlePath().filter(Boolean);
    const suite = titlePath.slice(1, -1).join(' › ') || 'E2E Suite';

    this.tests.push({
      suite,
      file: path.relative(process.cwd(), test.location.file).replace(/\\/g, '/'),
      name: test.title,
      description,
      status: result.status,
      duration_ms: result.duration,
      workerIndex: result.workerIndex,
      screenshots,
      errors: (result.errors || []).map((e) => e.message || String(e)),
      timestamp_cdmx: getCdmxTimestamp(),
    });
  }

  onEnd(result) {
    const durationMs = Date.now() - this.startTime;
    const endpoints = [];

    if (fs.existsSync(this.endpointsFile)) {
      const lines = fs.readFileSync(this.endpointsFile, 'utf8').split('\n').filter(Boolean);
      for (const line of lines) {
        try {
          endpoints.push(JSON.parse(line));
        } catch (_) {
          // ignore
        }
      }
    }

    const passed = this.tests.filter((t) => t.status === 'passed').length;
    const failed = this.tests.filter((t) => t.status === 'failed' || t.status === 'timedOut').length;
    const skipped = this.tests.filter((t) => t.status === 'skipped').length;

    const summary = {
      framework: 'Playwright (Frontend E2E JS)',
      executed_at_cdmx: getCdmxTimestamp(),
      executed_at_iso_cdmx: getCdmxIso(),
      status: result.status,
      success: result.status === 'passed' && failed === 0,
      workers: this.workers,
      total: this.tests.length,
      passed,
      failed,
      skipped,
      duration_ms: durationMs,
      tests: this.tests,
      endpoints,
    };

    fs.writeFileSync(
      path.join(this.reportsDir, 'playwright-results.json'),
      JSON.stringify(summary, null, 2),
      'utf8'
    );

    const logLines = [
      `=== REPORTE DE EJECUCIÓN PLAYWRIGHT (FRONTEND E2E) ===`,
      `Fecha/Hora (CDMX): ${summary.executed_at_cdmx}`,
      `Workers Paralelos: ${summary.workers} | Total: ${summary.total} | Aprobadas: ${summary.passed} | Fallidas: ${summary.failed} | Duración: ${summary.duration_ms} ms`,
      '',
      '--- PRUEBAS DESPLEGADAS ---',
      ...this.tests.map(
        (t, idx) =>
          `${idx + 1}. [${t.status.toUpperCase()}] [Worker #${t.workerIndex}] ${t.suite} :: ${t.name} (${t.duration_ms} ms)\n   Descripción: ${t.description}`
      ),
      '',
      '--- ENDPOINTS INTERCEPTADOS (T.R. | StatusCode | API | Timestamp CDMX) ---',
      ...endpoints.map(
        (e, idx) =>
          `${idx + 1}. T.R.: ${e.tr_display} | StatusCode: ${e.status_code} | API: ${e.api} | Timestamp: ${e.timestamp_cdmx}`
      ),
    ];
    fs.writeFileSync(path.join(this.logsDir, 'playwright-execution.log'), logLines.join('\n'), 'utf8');

    const html = this.buildExpandedHtml(summary);
    fs.writeFileSync(path.join(this.reportsDir, 'playwright-report-expanded.html'), html, 'utf8');
  }

  buildExpandedHtml(summary) {
    const esc = (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const testRows = summary.tests
      .map(
        (t, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${esc(t.suite)}</strong><br/><span class="muted">${esc(t.name)}</span></td>
        <td>${esc(t.description)}</td>
        <td>Worker #${t.workerIndex}</td>
        <td><span class="badge ${t.status === 'passed' ? 'ok' : 'fail'}">${esc(t.status.toUpperCase())}</span></td>
        <td>${t.duration_ms} ms</td>
      </tr>`
      )
      .join('');

    const epRows = summary.endpoints
      .map(
        (e, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${esc(e.tr_display)}</strong></td>
        <td><span class="badge ${e.status_code < 400 ? 'ok' : 'warn'}">${e.status_code}</span></td>
        <td><code>${esc(e.api)}</code></td>
        <td>${esc(e.timestamp_cdmx)}</td>
      </tr>`
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Reporte Desplegado Playwright E2E - UTEQ IDGS-16</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; margin: 28px; color: #0f172a; background: #f8fafc; }
  .header { background: #14532d; color: #fff; padding: 20px 24px; border-radius: 12px; margin-bottom: 20px; }
  .header p { margin: 4px 0 0; color: #dcfce7; font-size: 0.92rem; }
  .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-bottom: 24px; }
  .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; }
  .kpi span { display: block; font-size: 0.8rem; color: #64748b; }
  .kpi strong { font-size: 1.45rem; }
  table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 10px; overflow: hidden; margin-bottom: 28px; box-shadow: 0 2px 6px rgba(0,0,0,0.04); }
  th { background: #e2e8f0; text-align: left; padding: 10px 12px; font-size: 0.8rem; text-transform: uppercase; }
  td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; font-size: 0.88rem; vertical-align: top; }
  .muted { color: #475569; font-size: 0.84rem; }
  .badge { padding: 3px 8px; border-radius: 999px; font-size: 0.74rem; font-weight: 700; }
  .badge.ok { background: #dcfce7; color: #166534; }
  .badge.warn { background: #fef3c7; color: #92400e; }
  .badge.fail { background: #fee2e2; color: #991b1b; }
  code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 0.84rem; }
</style>
</head>
<body>
  <div class="header">
    <h1>Reporte Completo de Pruebas Frontend E2E (Playwright)</h1>
    <p>Ejecutado (CDMX): ${esc(summary.executed_at_cdmx)} · Workers optimizados: ${summary.workers} · Todas las pruebas desplegadas</p>
  </div>
  <div class="kpis">
    <div class="kpi"><span>Total de Pruebas</span><strong>${summary.total}</strong></div>
    <div class="kpi"><span>Aprobadas</span><strong style="color:#16a34a">${summary.passed}</strong></div>
    <div class="kpi"><span>Fallidas</span><strong style="color:#dc2626">${summary.failed}</strong></div>
    <div class="kpi"><span>Workers</span><strong>${summary.workers}</strong></div>
    <div class="kpi"><span>Duración Total</span><strong>${summary.duration_ms} ms</strong></div>
  </div>
  <h2>Detalle de Pruebas E2E Ejecutadas (Desplegadas)</h2>
  <table>
    <thead><tr><th>#</th><th>Suite / Prueba</th><th>Descripción</th><th>Worker</th><th>Estado</th><th>Duración</th></tr></thead>
    <tbody>${testRows}</tbody>
  </table>
  <h2>Endpoints Interceptados en Navegador (T.R. | StatusCode | API | Timestamp CDMX)</h2>
  <table>
    <thead><tr><th>#</th><th>T.R.</th><th>StatusCode</th><th>API</th><th>Timestamp (CDMX)</th></tr></thead>
    <tbody>${epRows}</tbody>
  </table>
</body>
</html>`;
  }
}

module.exports = PlaywrightCdmxReporter;
