/**
 * Reportero personalizado de Jest con horario CDMX, descripciones por prueba
 * y tabla completa de endpoints (T.R., StatusCode, API, Timestamp CDMX).
 * Genera:
 *  - reports/jest-results.json
 *  - reports/jest-report-expanded.html (todas las pruebas desplegadas)
 *  - reports/logs/jest-execution.log
 */

const fs = require('fs');
const path = require('path');
const { getCdmxTimestamp, getCdmxIso } = require('../../backend/src/utils/time');

class JestCdmxReporter {
  constructor() {
    this.reportsDir = path.join(process.cwd(), 'reports');
    this.logsDir = path.join(this.reportsDir, 'logs');
    this.endpointsFile = path.join(this.logsDir, 'jest-endpoints.ndjson');
  }

  onRunStart() {
    if (!fs.existsSync(this.logsDir)) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }
    // Limpiar archivo de endpoints previo antes de la nueva corrida
    if (fs.existsSync(this.endpointsFile)) {
      fs.unlinkSync(this.endpointsFile);
    }
  }

  onRunComplete(_contexts, results) {
    if (!fs.existsSync(this.logsDir)) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }

    const endpoints = [];
    if (fs.existsSync(this.endpointsFile)) {
      const lines = fs.readFileSync(this.endpointsFile, 'utf8').split('\n').filter(Boolean);
      for (const line of lines) {
        try {
          endpoints.push(JSON.parse(line));
        } catch (_) {
          // ignore malformed line
        }
      }
    }

    const tests = [];
    for (const suite of results.testResults) {
      const suiteFile = path.relative(process.cwd(), suite.testFilePath).replace(/\\/g, '/');
      for (const assertion of suite.testResults) {
        const rawTitle = assertion.title || '';
        const parts = rawTitle.split(' | Desc: ');
        const name = parts[0].trim();
        const description = parts[1]
          ? parts[1].trim()
          : `Valida el comportamiento del caso "${name}" en la suite ${assertion.ancestorTitles.join(' > ')}.`;

        tests.push({
          suite: assertion.ancestorTitles.join(' › ') || suiteFile,
          file: suiteFile,
          name,
          description,
          status: assertion.status,
          duration_ms: assertion.duration || 0,
          failureMessages: assertion.failureMessages || [],
          timestamp_cdmx: getCdmxTimestamp(),
        });
      }
    }

    const totalDurationMs = results.testResults.reduce(
      (acc, s) => acc + Math.max(0, (s.perfStats?.end || 0) - (s.perfStats?.start || 0)),
      0
    );

    const summary = {
      framework: 'Jest (Backend JS)',
      executed_at_cdmx: getCdmxTimestamp(),
      executed_at_iso_cdmx: getCdmxIso(),
      success: results.success,
      numTotalTestSuites: results.numTotalTestSuites,
      numPassedTestSuites: results.numPassedTestSuites,
      numFailedTestSuites: results.numFailedTestSuites,
      total: results.numTotalTests,
      passed: results.numPassedTests,
      failed: results.numFailedTests,
      pending: results.numPendingTests,
      duration_ms: totalDurationMs,
      tests,
      endpoints,
    };

    fs.writeFileSync(
      path.join(this.reportsDir, 'jest-results.json'),
      JSON.stringify(summary, null, 2),
      'utf8'
    );

    // Guardar log legible para GitHub Actions
    const logLines = [
      `=== REPORTE DE EJECUCIÓN JEST (BACKEND) ===`,
      `Fecha/Hora (CDMX): ${summary.executed_at_cdmx}`,
      `Total: ${summary.total} | Aprobadas: ${summary.passed} | Fallidas: ${summary.failed} | Duración: ${summary.duration_ms} ms`,
      '',
      '--- PRUEBAS DESPLEGADAS ---',
      ...tests.map(
        (t, idx) =>
          `${idx + 1}. [${t.status.toUpperCase()}] ${t.suite} :: ${t.name} (${t.duration_ms} ms)\n   Descripción: ${t.description}`
      ),
      '',
      '--- TRAZABILIDAD DE ENDPOINTS (T.R. | StatusCode | API | Timestamp CDMX) ---',
      ...endpoints.map(
        (e, idx) =>
          `${idx + 1}. T.R.: ${e.tr_display} | StatusCode: ${e.status_code} | API: ${e.api} | Timestamp: ${e.timestamp_cdmx}`
      ),
    ];
    fs.writeFileSync(path.join(this.logsDir, 'jest-execution.log'), logLines.join('\n'), 'utf8');

    // Generar reporte HTML independiente con TODAS las pruebas desplegadas
    const html = this.buildExpandedHtml(summary);
    fs.writeFileSync(path.join(this.reportsDir, 'jest-report-expanded.html'), html, 'utf8');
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
<title>Reporte Desplegado Jest Backend - UTEQ IDGS-16</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; margin: 28px; color: #0f172a; background: #f8fafc; }
  h1, h2 { color: #0f172a; }
  .header { background: #0f172a; color: #fff; padding: 20px 24px; border-radius: 12px; margin-bottom: 20px; }
  .header h1 { color: #ffffff; margin: 0; }
  .header h1 { color: #ffffff; margin: 0 0 6px; font-size: 1.55rem; }
  .header p { margin: 4px 0 0; color: #cbd5e1; font-size: 0.92rem; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; }
  .kpi span { display: block; font-size: 0.8rem; color: #64748b; }
  .kpi strong { font-size: 1.5rem; }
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
    <h1>Reporte Completo de Pruebas Backend (Jest)</h1>
    <p>Ejecutado (CDMX): ${esc(summary.executed_at_cdmx)} · Todas las pruebas desplegadas</p>
  </div>
  <div class="kpis">
    <div class="kpi"><span>Total de Pruebas</span><strong>${summary.total}</strong></div>
    <div class="kpi"><span>Aprobadas</span><strong style="color:#16a34a">${summary.passed}</strong></div>
    <div class="kpi"><span>Fallidas</span><strong style="color:#dc2626">${summary.failed}</strong></div>
    <div class="kpi"><span>Duración Total</span><strong>${summary.duration_ms} ms</strong></div>
  </div>
  <h2>Detalle de Pruebas Ejecutadas (Desplegadas)</h2>
  <table>
    <thead><tr><th>#</th><th>Suite / Prueba</th><th>Descripción</th><th>Estado</th><th>Duración</th></tr></thead>
    <tbody>${testRows}</tbody>
  </table>
  <h2>Registro de Endpoints Evaluados (T.R. | StatusCode | API | Timestamp CDMX)</h2>
  <table>
    <thead><tr><th>#</th><th>T.R.</th><th>StatusCode</th><th>API</th><th>Timestamp (CDMX)</th></tr></thead>
    <tbody>${epRows}</tbody>
  </table>
</body>
</html>`;
  }
}

module.exports = JestCdmxReporter;
