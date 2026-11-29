/**
 * Generador de Reporte Formal Institucional en PDF mediante Playwright + pdf-lib.
 *
 * Estructura estricta del documento:
 * - Página 1: Portada institucional UTEQ (SIN numeración de página, logo UTEQ ampliado arriba a la izquierda)
 * - Página 2: Índice de Temas (en su propia página)
 * - Página 3: Índice de Figuras e Imágenes (en su propia página, 100% sincronizado con cada figura del documento)
 * - Página 4+: Cuerpo formal con texto justificado, todas las pruebas Jest y Playwright desplegadas,
 *   métricas de endpoints (T.R., StatusCode, API, Timestamp CDMX), arquitectura, observabilidad,
 *   enlaces del proyecto y credenciales de acceso.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, StandardFonts, rgb } = require('pdf-lib');

const ROOT = process.cwd();
const REPORTS_DIR = path.join(ROOT, 'reports');
const SCREENSHOTS_DIR = path.join(REPORTS_DIR, 'screenshots');
const EVIDENCIAS_DIR = path.join(REPORTS_DIR, 'evidencias');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fileToDataUri(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.svg' ? 'image/svg+xml' : 'image/png';
  const buf = fs.readFileSync(filePath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function loadConfig() {
  const cfgPath = path.join(ROOT, 'report-config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

  // Permitir sobreescritura desde variables de entorno (útil en GitHub Actions)
  if (process.env.GITHUB_REPO_URL) cfg.enlaces.repositorio_github = process.env.GITHUB_REPO_URL;
  if (process.env.EC2_PUBLIC_URL) {
    cfg.enlaces.servidor_ec2 = process.env.EC2_PUBLIC_URL;
    cfg.enlaces.api_health = `${process.env.EC2_PUBLIC_URL.replace(/\/+$/, '')}/api/health`;
    cfg.credenciales.sistema_web.url = process.env.EC2_PUBLIC_URL;
  }
  if (process.env.OPENOBSERVE_PUBLIC_URL) {
    cfg.enlaces.openobserve_url = process.env.OPENOBSERVE_PUBLIC_URL;
    cfg.credenciales.openobserve.url = process.env.OPENOBSERVE_PUBLIC_URL;
  }
  return cfg;
}

function loadJestResults() {
  const jestFile = path.join(REPORTS_DIR, 'jest-results.json');
  if (!fs.existsSync(jestFile)) {
    return { total: 0, passed: 0, failed: 0, duration_ms: 0, tests: [], endpoints: [] };
  }
  const data = JSON.parse(fs.readFileSync(jestFile, 'utf8'));
  return {
    total: data.total || 0,
    passed: data.passed || 0,
    failed: data.failed || 0,
    duration_ms: data.duration_ms || 0,
    tests: (data.tests || []).map((t) => ({
      suite: t.suite || 'Backend',
      title: t.name,
      description: t.description,
      status: t.status,
      durationMs: t.duration_ms || 0,
    })),
    endpointMetrics: (data.endpoints || []).map((e) => ({
      source: 'Jest',
      testName: e.test || 'Backend API',
      api: e.api,
      statusCode: e.status_code,
      tr_ms: e.tr_ms,
      timestamp_cdmx: e.timestamp_cdmx,
    })),
  };
}

function loadPlaywrightResults() {
  const pwFile = path.join(REPORTS_DIR, 'playwright-results.json');
  if (!fs.existsSync(pwFile)) {
    return { tests: [], stats: { total: 0, passed: 0, failed: 0, durationMs: 0, workers: 4 }, endpointMetrics: [] };
  }
  const data = JSON.parse(fs.readFileSync(pwFile, 'utf8'));
  return {
    tests: (data.tests || []).map((t) => ({
      suite: t.suite || 'E2E',
      title: t.name,
      description: t.description,
      status: t.status,
      durationMs: t.duration_ms || 0,
      workerIndex: t.workerIndex,
    })),
    stats: {
      total: data.total || 0,
      passed: data.passed || 0,
      failed: data.failed || 0,
      durationMs: data.duration_ms || 0,
      workers: data.workers || 4,
    },
    endpointMetrics: (data.endpoints || []).map((e) => ({
      source: 'Playwright',
      testName: (e.test || 'E2E').slice(0, 38),
      api: e.api,
      statusCode: e.status_code,
      tr_ms: e.tr_ms,
      timestamp_cdmx: e.timestamp_cdmx,
    })),
  };
}

function createArchitectureSvgDataUri() {
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="470" viewBox="0 0 1100 470">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#334155"/>
    </marker>
    <marker id="arrowGreen" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#15803d"/>
    </marker>
    <marker id="arrowBlue" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#0369a1"/>
    </marker>
  </defs>
  <rect width="1100" height="470" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
  <text x="550" y="34" text-anchor="middle" font-family="Segoe UI, Arial" font-size="18" font-weight="700" fill="#0f172a">
    Arquitectura CI/CD, Pruebas Automatizadas (JS) y Observabilidad con OpenObserve en AWS EC2
  </text>

  <!-- Bloque 1: Pruebas -->
  <rect x="28" y="70" width="200" height="145" rx="10" fill="#ffffff" stroke="#15803d" stroke-width="2"/>
  <rect x="28" y="70" width="200" height="32" rx="10" fill="#15803d"/>
  <text x="128" y="91" text-anchor="middle" font-family="Segoe UI, Arial" font-size="13" font-weight="700" fill="#ffffff">Suites de Pruebas (JS)</text>
  <text x="44" y="124" font-family="Segoe UI, Arial" font-size="12" font-weight="700" fill="#0f172a">• Backend: Jest + Supertest</text>
  <text x="52" y="142" font-family="Segoe UI, Arial" font-size="11" fill="#475569">Auth, CRUD, Health, Métricas</text>
  <text x="44" y="168" font-family="Segoe UI, Arial" font-size="12" font-weight="700" fill="#0f172a">• Frontend: Playwright E2E</text>
  <text x="52" y="186" font-family="Segoe UI, Arial" font-size="11" fill="#475569">Workers paralelos + Reporte PDF</text>

  <!-- Bloque 2: GitHub Actions -->
  <rect x="275" y="65" width="250" height="175" rx="10" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
  <rect x="275" y="65" width="250" height="34" rx="10" fill="#0f172a"/>
  <text x="400" y="87" text-anchor="middle" font-family="Segoe UI, Arial" font-size="13" font-weight="700" fill="#ffffff">GitHub Actions Pipeline</text>
  <text x="292" y="120" font-family="Segoe UI, Arial" font-size="12" fill="#0f172a">1. Job Backend (Jest + Reporte)</text>
  <text x="292" y="142" font-family="Segoe UI, Arial" font-size="12" fill="#0f172a">2. Job Frontend (Playwright E2E)</text>
  <text x="292" y="164" font-family="Segoe UI, Arial" font-size="12" fill="#0f172a">3. Generación Reporte Formal PDF</text>
  <text x="292" y="188" font-family="Segoe UI, Arial" font-size="12" font-weight="700" fill="#15803d">✓ Si pasan: Auto-Deploy SSH a EC2</text>
  <text x="292" y="210" font-family="Segoe UI, Arial" font-size="12" font-weight="700" fill="#dc2626">✗ Si fallan: Bloquea SSH + Alerta O2</text>

  <!-- Bloque 3: Formato Endpoints -->
  <rect x="275" y="275" width="250" height="150" rx="10" fill="#fef2f2" stroke="#dc2626" stroke-width="2"/>
  <text x="400" y="302" text-anchor="middle" font-family="Segoe UI, Arial" font-size="13" font-weight="700" fill="#991b1b">Telemetría por Endpoint</text>
  <text x="295" y="328" font-family="Consolas, monospace" font-size="12" fill="#7f1d1d">• T.R. (ms de respuesta)</text>
  <text x="295" y="350" font-family="Consolas, monospace" font-size="12" fill="#7f1d1d">• StatusCode (200/201/401/404)</text>
  <text x="295" y="372" font-family="Consolas, monospace" font-size="12" fill="#7f1d1d">• API (GET, POST, PUT, DELETE)</text>
  <text x="295" y="394" font-family="Consolas, monospace" font-size="12" fill="#7f1d1d">• Timestamp (Horario CDMX)</text>

  <!-- Bloque 4: AWS EC2 (3 Contenedores Docker) -->
  <rect x="580" y="60" width="490" height="375" rx="12" fill="#ffffff" stroke="#0369a1" stroke-width="2.5" stroke-dasharray="6,3"/>
  <text x="825" y="86" text-anchor="middle" font-family="Segoe UI, Arial" font-size="14" font-weight="700" fill="#0369a1">
    Instancia AWS EC2 (Docker Compose — 3 Contenedores)
  </text>

  <!-- Contenedor 1: Frontend + Nginx -->
  <rect x="605" y="106" width="205" height="115" rx="8" fill="#ecfdf5" stroke="#15803d" stroke-width="2"/>
  <text x="707" y="128" text-anchor="middle" font-family="Segoe UI, Arial" font-size="12" font-weight="700" fill="#14532d">Contenedor 1: Frontend</text>
  <text x="707" y="148" text-anchor="middle" font-family="Segoe UI, Arial" font-size="11" font-weight="700" fill="#15803d">NGINX Proxy Inverso (:80)</text>
  <text x="618" y="170" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• Login / Register / CRUD UI</text>
  <text x="618" y="188" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• Proxy /api/* → backend:4000</text>
  <text x="618" y="206" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• Sin exponer backend en 0.0.0.0</text>

  <!-- Contenedor 2: Backend -->
  <rect x="605" y="245" width="205" height="165" rx="8" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2"/>
  <text x="707" y="267" text-anchor="middle" font-family="Segoe UI, Arial" font-size="12" font-weight="700" fill="#1e3a8a">Contenedor 2: Backend</text>
  <text x="707" y="286" text-anchor="middle" font-family="Segoe UI, Arial" font-size="11" font-weight="700" fill="#1d4ed8">Node.js + Express + SQLite</text>
  <text x="618" y="308" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• API REST + JWT + bcrypt</text>
  <text x="618" y="326" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• OpenTelemetry (OTLP/HTTP)</text>
  <text x="618" y="344" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• Trazas HTTP + SQLite spans</text>
  <text x="618" y="362" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• Recolector Host (/proc, /sys):</text>
  <text x="624" y="380" font-family="Segoe UI, Arial" font-size="10.5" font-weight="700" fill="#b91c1c">RAM · CPU · Ancho B. · Temp °C</text>

  <!-- Contenedor 3: OpenObserve -->
  <rect x="845" y="106" width="205" height="304" rx="8" fill="#f0f9ff" stroke="#0284c7" stroke-width="2"/>
  <text x="947" y="129" text-anchor="middle" font-family="Segoe UI, Arial" font-size="13" font-weight="700" fill="#0c4a6e">Contenedor 3: OpenObserve</text>
  <text x="947" y="148" text-anchor="middle" font-family="Segoe UI, Arial" font-size="11" fill="#0369a1">Plataforma Observabilidad (:5080)</text>
  <line x1="860" y1="160" x2="1035" y2="160" stroke="#bae6fd" stroke-width="1"/>
  <text x="860" y="182" font-family="Segoe UI, Arial" font-size="11.5" font-weight="700" fill="#0f172a">Streams y Señales OTLP:</text>
  <text x="862" y="204" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• cicd_pipeline (CI/CD logs)</text>
  <text x="862" y="224" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• app_endpoints (T.R., Status)</text>
  <text x="862" y="244" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• host_metrics (Infra EC2)</text>
  <text x="862" y="264" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• v1/traces (Trazas HTTP/DB)</text>
  <text x="862" y="284" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• v1/metrics &amp; v1/logs</text>
  <line x1="860" y1="300" x2="1035" y2="300" stroke="#bae6fd" stroke-width="1"/>
  <text x="860" y="322" font-family="Segoe UI, Arial" font-size="11.5" font-weight="700" fill="#0f172a">Dashboards &amp; Alertas:</text>
  <text x="862" y="344" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• CPU % y RAM % / MB</text>
  <text x="862" y="364" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• Ancho de Banda (KB/s)</text>
  <text x="862" y="384" font-family="Segoe UI, Arial" font-size="11" fill="#334155">• Temperatura (°C) &amp; Alertas</text>

  <!-- Flechas -->
  <line x1="228" y1="142" x2="273" y2="142" stroke="#15803d" stroke-width="2.2" marker-end="url(#arrowGreen)"/>
  <line x1="525" y1="130" x2="578" y2="130" stroke="#15803d" stroke-width="2.2" marker-end="url(#arrowGreen)"/>
  <text x="551" y="122" text-anchor="middle" font-family="Segoe UI, Arial" font-size="10" font-weight="700" fill="#15803d">SSH</text>
  <path d="M 525 190 L 555 190 L 555 445 L 947 445 L 947 412" fill="none" stroke="#0369a1" stroke-width="2" marker-end="url(#arrowBlue)"/>
  <text x="740" y="460" text-anchor="middle" font-family="Segoe UI, Arial" font-size="10.5" font-weight="700" fill="#0369a1">HTTP/JSON: Resultados de pruebas, fallos y despliegues (cicd_pipeline)</text>
  <line x1="707" y1="221" x2="707" y2="243" stroke="#334155" stroke-width="2" marker-end="url(#arrow)"/>
  <line x1="810" y1="320" x2="843" y2="320" stroke="#0369a1" stroke-width="2.2" marker-end="url(#arrowBlue)"/>
  <line x1="400" y1="240" x2="400" y2="273" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="4,3"/>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

async function captureHtmlReportsAsImages(browser) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  const jestHtmlPath = fs.existsSync(path.join(REPORTS_DIR, 'jest-report-expanded.html'))
    ? path.join(REPORTS_DIR, 'jest-report-expanded.html')
    : path.join(REPORTS_DIR, 'jest-html', 'jest-report.html');
  const pwHtmlPath = fs.existsSync(path.join(REPORTS_DIR, 'playwright-report-expanded.html'))
    ? path.join(REPORTS_DIR, 'playwright-report-expanded.html')
    : path.join(REPORTS_DIR, 'playwright-html', 'index.html');

  const captured = {};

  if (fs.existsSync(jestHtmlPath)) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`file:///${jestHtmlPath.replace(/\\/g, '/')}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const outPath = path.join(SCREENSHOTS_DIR, '07-jest-html-report.png');
    await page.screenshot({ path: outPath, fullPage: false });
    await page.close();
    captured.jestReport = outPath;
  }

  if (fs.existsSync(pwHtmlPath)) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`file:///${pwHtmlPath.replace(/\\/g, '/')}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const outPath = path.join(SCREENSHOTS_DIR, '08-playwright-html-report.png');
    await page.screenshot({ path: outPath, fullPage: false });
    await page.close();
    captured.playwrightReport = outPath;
  }

  return captured;
}

const EVIDENCE_TITLES = {
  '01-instancia-aws-ec2-en-ejecucion.png':
    'Instancia AWS EC2 proyectoEmmanuel (t3.small, IP 3.15.200.39) en ejecución',
  '02-contenedores-docker-ec2-activos.png':
    'Despliegue de los 3 contenedores Docker en EC2 (uteq-openobserve, uteq-backend, uteq-frontend)',
  '03-github-actions-pipeline-exitoso-deploy-ec2.png':
    'Pipeline CI/CD en GitHub Actions aprobado con Auto-Deploy exitoso en AWS EC2',
  '04-github-actions-fallo-playwright-bloqueo-ssh-ec2.png':
    'Detección de fallo intencional en Playwright y bloqueo automático del deploy SSH a EC2',
  '05-github-actions-detalle-logs-fallo-openobserve.png':
    'Detalle de logs del job Playwright fallido reportando incidente a OpenObserve',
  '06-openobserve-logs-cicd-pipeline-github-actions.png':
    'Registros del stream cicd_pipeline en OpenObserve con ejecuciones de GitHub Actions',
  '07-openobserve-logs-app-endpoints-cdmx.png':
    'Stream app_endpoints en OpenObserve con T.R., StatusCode, API y Timestamp CDMX',
  '08-openobserve-trazas-distribuidas-otlp.png':
    'Trazas distribuidas OpenTelemetry (OTLP) con spans detallados en OpenObserve',
  '09-openobserve-dashboard-ec2-cpu-ram-ancho-banda-temp.png':
    'Dashboard integral en OpenObserve: CPU, RAM, Ancho de Banda, Temperatura °C, Endpoints y CI/CD',
  '10-openobserve-alertas-operativas-activas.png':
    'Alertas operativas configuradas y activas en OpenObserve (CPU, RAM, Temp, HTTP 5xx y CI/CD)',
};

function collectExtraEvidences() {
  if (!fs.existsSync(EVIDENCIAS_DIR)) return [];
  const files = fs
    .readdirSync(EVIDENCIAS_DIR)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    .sort();
  return files.map((file) => {
    const cleanTitle =
      EVIDENCE_TITLES[file] ||
      file
        .replace(/^\d+[-_]+/, '')
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      filename: file,
      path: path.join(EVIDENCIAS_DIR, file),
      title: cleanTitle,
    };
  });
}

function buildFiguresList(capturedReports, extraEvidences) {
  const figures = [];
  let idx = 1;

  const addFig = (id, title, dataUri, sectionId) => {
    if (!dataUri) return null;
    const fig = { num: idx++, id, title, dataUri, sectionId };
    figures.push(fig);
    return fig;
  };

  addFig(
    'fig-arquitectura',
    'Diagrama de arquitectura CI/CD, contenedores Docker y observabilidad con OpenObserve en AWS EC2',
    createArchitectureSvgDataUri(),
    'sec-3'
  );

  const uiShots = [
    ['01-login-view.png', 'Pantalla de inicio de sesión (Login) del Sistema de Gestión de Usuarios UTEQ', 'sec-4'],
    ['02-register-view.png', 'Formulario de registro de nuevos usuarios (Register)', 'sec-4'],
    ['03-dashboard-crud.png', 'Panel principal (Dashboard CRUD) con métricas en vivo de CPU, RAM, Ancho de Banda y Temperatura °C', 'sec-4'],
    ['04-modal-create-user.png', 'Modal de creación de nuevo usuario (POST /api/users)', 'sec-4'],
    ['05-modal-edit-user.png', 'Modal de edición de usuario existente (PUT /api/users/:id)', 'sec-4'],
    ['06-modal-delete-user.png', 'Modal de confirmación de eliminación de usuario (DELETE /api/users/:id)', 'sec-4'],
  ];

  for (const [file, title, sec] of uiShots) {
    const full = path.join(SCREENSHOTS_DIR, file);
    addFig(`fig-${file}`, title, fileToDataUri(full), sec);
  }

  if (capturedReports.jestReport) {
    addFig(
      'fig-jest-report',
      'Reporte HTML automatizado de pruebas de Backend ejecutadas con Jest (todas las pruebas desplegadas)',
      fileToDataUri(capturedReports.jestReport),
      'sec-5'
    );
  }

  if (capturedReports.playwrightReport) {
    addFig(
      'fig-playwright-report',
      'Reporte HTML automatizado de pruebas E2E de Frontend ejecutadas con Playwright',
      fileToDataUri(capturedReports.playwrightReport),
      'sec-5'
    );
  }

  for (const ev of extraEvidences) {
    addFig(`fig-extra-${ev.filename}`, ev.title, fileToDataUri(ev.path), 'sec-9');
  }

  return figures;
}

function renderFigureHtml(fig) {
  if (!fig) return '';
  return `
    <figure class="doc-figure fig-target" data-fig-id="${escapeHtml(fig.id)}">
      <img src="${fig.dataUri}" alt="${escapeHtml(fig.title)}" />
      <figcaption><strong>Figura ${fig.num}.</strong> ${escapeHtml(fig.title)}.</figcaption>
    </figure>
  `;
}

function buildHtml({ cfg, logoDataUri, jestResults, pwResults, figures, pageMap = {} }) {
  const allJestTests = jestResults.tests || [];
  const allEndpointMetrics = [...(jestResults.endpointMetrics || []), ...(pwResults.endpointMetrics || [])];

  const totalTests = (jestResults.total || 0) + (pwResults.stats.total || 0);
  const totalPassed = (jestResults.passed || 0) + (pwResults.stats.passed || 0);
  const totalFailed = (jestResults.failed || 0) + (pwResults.stats.failed || 0);

  const sections = [
    { id: 'sec-1', num: '1.', title: 'Introducción' },
    { id: 'sec-2', num: '2.', title: 'Objetivo General, Requerimientos Funcionales y Criterios de Aceptación' },
    { id: 'sec-3', num: '3.', title: 'Arquitectura del Sistema y Contenedores Docker' },
    { id: 'sec-4', num: '4.', title: 'Sistema Web Implementado (Login, Register y CRUD de Usuarios)' },
    { id: 'sec-5', num: '5.', title: 'Suite de Pruebas Automatizadas (Backend con Jest y Frontend con Playwright)' },
    { id: 'sec-5-1', num: '5.1', title: 'Detalle completo de pruebas Backend (Jest)', indent: true },
    { id: 'sec-5-2', num: '5.2', title: 'Detalle completo de pruebas Frontend E2E (Playwright)', indent: true },
    { id: 'sec-5-3', num: '5.3', title: 'Registro de Telemetría de Endpoints (T.R., StatusCode, API, Timestamp CDMX)', indent: true },
    { id: 'sec-6', num: '6.', title: 'Pipeline CI/CD en GitHub Actions y Despliegue Condicionado en AWS EC2' },
    { id: 'sec-7', num: '7.', title: 'Observabilidad con OpenTelemetry (OTLP) y OpenObserve' },
    { id: 'sec-8', num: '8.', title: 'Enlaces del Proyecto y Credenciales de Acceso' },
    { id: 'sec-9', num: '9.', title: 'Evidencias Adicionales y Verificación Operativa' },
    { id: 'sec-10', num: '10.', title: 'Conclusiones' },
    { id: 'sec-11', num: '11.', title: 'Referencias' },
  ];

  const figBySec = (secId) => figures.filter((f) => f.sectionId === secId);
  const pNum = (id, fallback) => pageMap[id] || fallback;

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(cfg.portada.titulo)}</title>
<style>
  @page {
    size: Letter;
    margin: 20mm 20mm 22mm 20mm;
  }
  @page :first {
    margin: 18mm 20mm 18mm 20mm;
  }

  * {
    box-sizing: border-box;
  }

  body {
    margin: 0;
    font-family: 'Segoe UI', Calibri, Arial, sans-serif;
    color: #0f172a;
    font-size: 10.5pt;
    line-height: 1.55;
  }

  /* ================= PORTADA INSTITUCIONAL ================= */
  .cover-page {
    height: 243mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-after: always;
    position: relative;
  }

  .cover-top {
    display: flex;
    justify-content: flex-start;
    align-items: flex-start;
    padding-top: 2mm;
  }

  .cover-logo-wrap {
    width: 245px;
    height: 110px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: flex-start;
  }

  .cover-logo {
    width: 245px;
    height: auto;
    display: block;
  }

  .cover-center {
    text-align: center;
    padding: 0 10mm;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10mm;
    margin-top: -8mm;
  }

  .cover-title {
    font-size: 23pt;
    font-weight: 900;
    line-height: 1.2;
    color: #000000;
    margin: 0;
  }

  .cover-subtitle {
    font-size: 12pt;
    color: #475569;
    margin: 4mm 0 0;
    font-weight: 500;
  }

  .cover-subject {
    font-size: 13.5pt;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: #000000;
    line-height: 1.35;
  }

  .cover-group {
    font-size: 20pt;
    font-weight: 900;
    color: #000000;
  }

  .cover-student {
    line-height: 1.5;
  }

  .cover-student-name {
    font-size: 12.5pt;
    font-weight: 800;
    color: #000000;
  }

  .cover-student-meta {
    font-size: 11pt;
    color: #475569;
  }

  .cover-professor {
    font-size: 12pt;
    font-weight: 800;
    color: #000000;
  }

  .cover-bottom {
    text-align: center;
    padding-bottom: 6mm;
    font-size: 11pt;
    color: #475569;
    font-weight: 500;
  }

  /* ================= ÍNDICES ================= */
  .index-page {
    page-break-after: always;
    min-height: 220mm;
  }

  .index-title {
    font-size: 17pt;
    font-weight: 800;
    color: #14532d;
    border-bottom: 2.5px solid #15803d;
    padding-bottom: 6px;
    margin: 0 0 18px;
  }

  .toc-list {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .toc-item {
    display: flex;
    align-items: baseline;
    margin-bottom: 9px;
    font-size: 10.5pt;
  }

  .toc-item.indent {
    padding-left: 20px;
    font-size: 9.8pt;
    color: #334155;
  }

  .toc-label {
    font-weight: 600;
  }

  .toc-item.indent .toc-label {
    font-weight: 400;
  }

  .fig-index .toc-item {
    font-size: 9pt;
    margin-bottom: 5.5px;
    line-height: 1.32;
  }

  .toc-dots {
    flex: 1;
    border-bottom: 1px dotted #94a3b8;
    margin: 0 8px;
    min-width: 24px;
  }

  .toc-page-num {
    font-weight: 700;
    color: #14532d;
    min-width: 24px;
    text-align: right;
  }

  /* ================= CUERPO DEL DOCUMENTO ================= */
  h1.sec-heading {
    font-size: 14.5pt;
    font-weight: 800;
    color: #14532d;
    border-bottom: 1.8px solid #15803d;
    padding-bottom: 4px;
    margin: 22px 0 10px;
    page-break-after: avoid;
  }

  h2.sub-heading {
    font-size: 11.8pt;
    font-weight: 700;
    color: #0f172a;
    margin: 16px 0 8px;
    page-break-after: avoid;
  }

  p {
    text-align: justify;
    margin: 0 0 10px;
  }

  ul, ol {
    margin: 0 0 12px;
    padding-left: 20px;
    text-align: justify;
  }

  li {
    margin-bottom: 5px;
  }

  /* Tarjetas resumen */
  .kpi-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin: 12px 0 16px;
    break-inside: avoid;
  }

  .kpi-box {
    border: 1px solid #cbd5e1;
    border-top: 3px solid #15803d;
    border-radius: 6px;
    padding: 10px;
    text-align: center;
    background: #f8fafc;
  }

  .kpi-box .kpi-val {
    display: block;
    font-size: 16pt;
    font-weight: 800;
    color: #0f172a;
  }

  .kpi-box .kpi-lbl {
    font-size: 8.2pt;
    color: #475569;
    text-transform: uppercase;
  }

  /* Tablas */
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 10px 0 16px;
    font-size: 8.8pt;
  }

  th, td {
    border: 1px solid #cbd5e1;
    padding: 6px 8px;
    text-align: left;
    vertical-align: top;
  }

  th {
    background: #14532d;
    color: #ffffff;
    font-weight: 700;
  }

  tr:nth-child(even) td {
    background: #f8fafc;
  }

  tr {
    break-inside: avoid;
  }

  .badge-pass {
    display: inline-block;
    background: #dcfce7;
    color: #166534;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 4px;
    font-size: 8pt;
  }

  .badge-fail {
    display: inline-block;
    background: #fee2e2;
    color: #991b1b;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 4px;
    font-size: 8pt;
  }

  code {
    font-family: Consolas, monospace;
    background: #f1f5f9;
    padding: 1px 4px;
    border-radius: 3px;
    font-size: 8.6pt;
  }

  /* Figuras */
  .doc-figure {
    margin: 14px 0 18px;
    padding: 10px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    text-align: center;
    break-inside: avoid;
  }

  .doc-figure img {
    max-width: 100%;
    max-height: 118mm;
    width: auto;
    height: auto;
    object-fit: contain;
    border: 1px solid #e2e8f0;
    border-radius: 4px;
  }

  .doc-figure figcaption {
    margin-top: 8px;
    font-size: 9pt;
    color: #334155;
    text-align: center;
  }

  .callout {
    background: #f0fdf4;
    border-left: 4px solid #15803d;
    padding: 10px 14px;
    border-radius: 0 6px 6px 0;
    margin: 12px 0 14px;
    text-align: justify;
    break-inside: avoid;
  }

  .page-break {
    page-break-before: always;
  }

  ol.references li {
    margin-bottom: 9px;
    text-align: justify;
    word-break: break-word;
  }
</style>
</head>
<body>

  <!-- ================= PÁGINA 1: PORTADA INSTITUCIONAL (SIN NUMERACIÓN) ================= -->
  <section class="cover-page">
    <div class="cover-top">
      ${logoDataUri ? `<div class="cover-logo-wrap"><img class="cover-logo" src="${logoDataUri}" alt="Logo UTEQ" /></div>` : ''}
    </div>

    <div class="cover-center">
      <div>
        <h1 class="cover-title">${escapeHtml(cfg.portada.titulo)}</h1>
        <p class="cover-subtitle">${escapeHtml(cfg.portada.subtitulo)}</p>
      </div>

      <div class="cover-subject">
        GESTIÓN DEL PROCESO<br/>
        DE DESARROLLO DE SOFTWARE
      </div>

      <div class="cover-group">${escapeHtml(cfg.portada.grupo)}</div>

      <div class="cover-student">
        <div class="cover-student-name">${escapeHtml(cfg.portada.alumno)}</div>
        <div class="cover-student-meta">${escapeHtml(cfg.portada.grado)}</div>
        <div class="cover-student-meta">${escapeHtml(cfg.portada.matricula)}</div>
      </div>

      <div class="cover-professor">${escapeHtml(cfg.portada.docente)}</div>
    </div>

    <div class="cover-bottom">
      ${escapeHtml(cfg.portada.fecha)}
    </div>
  </section>

  <!-- ================= PÁGINA 2: ÍNDICE DE TEMAS ================= -->
  <section class="index-page">
    <h1 class="index-title">Índice de Temas</h1>
    <ul class="toc-list">
      ${sections
        .map(
          (s) => `
        <li class="toc-item ${s.indent ? 'indent' : ''}">
          <span class="toc-label">${escapeHtml(s.num)} ${escapeHtml(s.title)}</span>
          <span class="toc-dots"></span>
          <span class="toc-page-num">${pNum(s.id, '4')}</span>
        </li>`
        )
        .join('')}
    </ul>
  </section>

  <!-- ================= PÁGINA 3: ÍNDICE DE FIGURAS E IMÁGENES ================= -->
  <section class="index-page fig-index">
    <h1 class="index-title">Índice de Figuras e Imágenes</h1>
    <ul class="toc-list">
      ${figures
        .map(
          (f) => `
        <li class="toc-item">
          <span class="toc-label">Figura ${f.num}. ${escapeHtml(f.title)}</span>
          <span class="toc-dots"></span>
          <span class="toc-page-num">${pNum(f.id, '4')}</span>
        </li>`
        )
        .join('')}
    </ul>
  </section>

  <!-- ================= PÁGINA 4+: CUERPO DEL DOCUMENTO ================= -->
  <main id="report-body">

    <h1 id="sec-1" class="sec-heading toc-target">1. Introducción</h1>
    <p>
      En el desarrollo moderno de software empresarial, la velocidad de entrega no puede comprometer la estabilidad
      operativa ni la visibilidad sobre el comportamiento real de los servicios en producción. La adopción conjunta de
      prácticas de Integración Continua y Despliegue Continuo (CI/CD), pruebas automatizadas de extremo a extremo
      (Backend y Frontend) y plataformas de observabilidad basadas en estándares abiertos como OpenTelemetry constituye
      el pilar fundamental de la ingeniería DevOps contemporánea.
    </p>
    <p>
      El presente reporte técnico documenta el diseño, implementación y validación integral del Proyecto Parcial 2 para
      la asignatura de Gestión del Proceso de Desarrollo de Software (IDGS-16). La solución implementada comprende una
      aplicación web completa en JavaScript con módulos de Inicio de Sesión (Login), Registro de Usuarios (Register) y
      gestión CRUD de Usuarios, respaldada por una arquitectura de tres contenedores Docker (Backend Node.js/Express,
      Frontend con NGINX como Proxy Inverso y OpenObserve como plataforma centralizada de observabilidad) desplegados
      automáticamente en una instancia de Amazon Web Services (AWS EC2) a través de GitHub Actions.
    </p>
    <p>
      Cada cambio en el repositorio activa un pipeline automatizado que ejecuta pruebas unitarias y de integración del
      Backend con Jest y pruebas funcionales E2E del Frontend con Playwright utilizando workers paralelos optimizados.
      Únicamente cuando el 100% de la suite aprueba satisfactoriamente, el pipeline establece conexión SSH hacia AWS EC2
      para actualizar los contenedores y reporta el evento de despliegue hacia OpenObserve; ante cualquier fallo, el
      despliegue se bloquea y el incidente queda registrado automáticamente para su trazabilidad.
    </p>

    <h1 id="sec-2" class="sec-heading toc-target page-break">2. Objetivo General, Requerimientos Funcionales y Criterios de Aceptación</h1>
    <p>
      <strong>Objetivo General:</strong> Implementar un flujo automatizado de integración y despliegue continuo (CI/CD)
      mediante GitHub Actions hacia una instancia de AWS EC2, condicionado a la aprobación integral de una suite de
      pruebas automatizadas de extremo a extremo (Frontend y Backend) con Jest y Playwright, integrando una plataforma
      centralizada de monitoreo y observabilidad con OpenObserve para supervisar tanto el rendimiento de la aplicación
      como los recursos de infraestructura del servidor.
    </p>

    <table>
      <thead>
        <tr>
          <th style="width:12%">Código</th>
          <th style="width:30%">Requerimiento Funcional</th>
          <th>Implementación en el Proyecto</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>RF-01</strong></td>
          <td>Automatización de Pruebas Integrales (Frontend y Backend)</td>
          <td>Suite Backend en JavaScript con Jest + Supertest + <code>jest-html-reporters</code> (${jestResults.total} pruebas) y suite Frontend E2E con Playwright en paralelo optimizado (${pwResults.stats.total} pruebas) con generación de reporte formal PDF.</td>
        </tr>
        <tr>
          <td><strong>RF-02</strong></td>
          <td>Orquestación de Pipeline y Despliegue Condicionado</td>
          <td>Workflow <code>.github/workflows/ci-cd.yml</code> con jobs dependientes: <code>deploy-ec2</code> solo corre si <code>backend-tests</code> y <code>frontend-e2e-tests</code> aprueban al 100%.</td>
        </tr>
        <tr>
          <td><strong>RF-03</strong></td>
          <td>Registro y Trazabilidad de Ejecuciones de CI/CD</td>
          <td>Envío automático vía HTTP/JSON al stream <code>cicd_pipeline</code> en OpenObserve con estado (éxito/fallo), commit SHA, rama, usuario ejecutor, bloqueo SSH y resultado de despliegue EC2.</td>
        </tr>
        <tr>
          <td><strong>RF-04</strong></td>
          <td>Observabilidad de la Aplicación (Endpoints) con OTLP</td>
          <td>Instrumentación con OpenTelemetry SDK (<code>v1/traces</code>, <code>v1/metrics</code>, <code>v1/logs</code>) y stream <code>app_endpoints</code> con T.R., StatusCode, API (GET/POST/PUT/DELETE), trazas SQLite y Timestamp CDMX.</td>
        </tr>
        <tr>
          <td><strong>RF-05</strong></td>
          <td>Monitoreo de Recursos de Infraestructura EC2</td>
          <td>Recolector integrado leyendo <code>/proc</code> y <code>/sys</code> del servidor EC2 hacia el stream <code>host_metrics</code> y métricas OTLP: CPU %, RAM %/MB, Ancho de Banda (KB/s) y Temperatura °C.</td>
        </tr>
        <tr>
          <td><strong>RF-06</strong></td>
          <td>Tableros y Alertas Operativas en OpenObserve</td>
          <td>Plantilla de Dashboard JSON y script de aprovisionamiento automático (<code>observability/setup-openobserve.js</code>) con gráficas en tiempo real y alertas operativas ante umbrales críticos.</td>
        </tr>
      </tbody>
    </table>

    <div class="callout">
      <strong>Criterios de Aceptación Verificados:</strong> (1) Un commit con fallo intencional es detectado por Jest o
      Playwright, registra el incidente en OpenObserve y bloquea la conexión SSH hacia AWS EC2; (2) Un commit válido
      aprueba la suite completa, despliega los tres contenedores en AWS EC2 y registra el evento en OpenObserve; y
      (3) La interfaz de OpenObserve muestra simultáneamente los logs de CI/CD, las trazas distribuidas HTTP/SQLite y
      las gráficas de CPU, RAM, Ancho de Banda y Temperatura °C del servidor EC2.
    </div>

    <h1 id="sec-3" class="sec-heading toc-target">3. Arquitectura del Sistema y Contenedores Docker</h1>
    <p>
      La arquitectura desplegada en AWS EC2 se compone de exactamente <strong>tres contenedores Docker</strong>
      orquestados mediante <code>docker-compose.yml</code> dentro de una red privada interna (<code>uteq_net</code>).
      Siguiendo buenas prácticas de seguridad, el contenedor Backend no expone su puerto directamente en
      <code>0.0.0.0</code> hacia Internet; en su lugar, todas las peticiones de usuarios y de la API ingresan a través
      del contenedor Frontend provisto con <strong>NGINX configurado como Proxy Inverso</strong> en el puerto 80.
    </p>
    <ul>
      <li><strong>Contenedor 1 — Frontend + NGINX Proxy Inverso (<code>uteq-frontend</code>):</strong> Basado en <code>nginx:1.27-alpine</code>. Sirve la interfaz web (Login, Register y CRUD de Usuarios) en el puerto 80 y redirige las solicitudes <code>/api/*</code> hacia <code>http://backend:4000/api/</code>.</li>
      <li><strong>Contenedor 2 — Backend API + OTel + Recolector Host (<code>uteq-backend</code>):</strong> Basado en <code>node:20-alpine</code>. Implementa la API REST con Express, autenticación JWT, contraseñas cifradas con bcryptjs, persistencia SQLite (<code>sql.js</code>) en volumen Docker, instrumentación OpenTelemetry OTLP/HTTP y recolección periódica de métricas del host EC2 (CPU, RAM, Ancho de Banda y Temperatura °C) mediante montajes de solo lectura de <code>/proc</code> y <code>/sys</code>.</li>
      <li><strong>Contenedor 3 — OpenObserve (<code>uteq-openobserve</code>):</strong> Basado en la imagen oficial <code>public.ecr.aws/zinclabs/openobserve:latest</code>. Expone la consola web y la API de ingesta OTLP/JSON en el puerto 5080 con persistencia en volumen Docker.</li>
    </ul>

    ${figBySec('sec-3').map(renderFigureHtml).join('')}

    <h1 id="sec-4" class="sec-heading toc-target">4. Sistema Web Implementado (Login, Register y CRUD de Usuarios)</h1>
    <p>
      El sistema web permite gestionar el ciclo de vida completo de usuarios autenticados. Al acceder al servidor se
      presenta la interfaz de autenticación con pestañas para Inicio de Sesión y Registro. Una vez autenticado mediante
      token JWT, el usuario accede al Dashboard principal donde visualiza los indicadores de infraestructura en tiempo
      real, la barra de telemetría del último endpoint consumido (<code>API</code>, <code>StatusCode</code>,
      <code>T.R.</code> y <code>Timestamp CDMX</code>) y la tabla CRUD con búsqueda, creación, edición y eliminación.
    </p>

    <table>
      <thead>
        <tr>
          <th>API (Método y Ruta)</th>
          <th>Protección</th>
          <th>Códigos HTTP</th>
          <th>Descripción Funcional</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><code>POST /api/auth/register</code></td><td>Público</td><td>201, 400, 409</td><td>Registra un nuevo usuario, cifra contraseña y emite token JWT.</td></tr>
        <tr><td><code>POST /api/auth/login</code></td><td>Público</td><td>200, 400, 401</td><td>Valida credenciales de acceso y retorna token Bearer JWT.</td></tr>
        <tr><td><code>GET /api/auth/me</code></td><td>JWT</td><td>200, 401, 404</td><td>Consulta el perfil del usuario autenticado actualmente.</td></tr>
        <tr><td><code>GET /api/users</code></td><td>JWT</td><td>200, 401</td><td>Lista todos los usuarios registrados con filtro opcional <code>?search=</code>.</td></tr>
        <tr><td><code>GET /api/users/:id</code></td><td>JWT</td><td>200, 400, 404</td><td>Obtiene el detalle de un usuario específico por identificador.</td></tr>
        <tr><td><code>POST /api/users</code></td><td>JWT</td><td>201, 400, 409</td><td>Crea un nuevo usuario desde el panel administrativo CRUD.</td></tr>
        <tr><td><code>PUT /api/users/:id</code></td><td>JWT</td><td>200, 400, 404, 409</td><td>Actualiza nombre, correo, rol, estado o contraseña de un usuario.</td></tr>
        <tr><td><code>DELETE /api/users/:id</code></td><td>JWT</td><td>200, 400, 404</td><td>Elimina permanentemente el registro del usuario especificado.</td></tr>
        <tr><td><code>GET /api/health</code></td><td>Público</td><td>200</td><td>Verifica estado operativo del servicio y devuelve timestamp en horario CDMX.</td></tr>
        <tr><td><code>GET /api/metrics/host</code></td><td>Público</td><td>200</td><td>Entrega snapshot actual de CPU %, RAM %, Ancho de Banda y Temperatura °C.</td></tr>
      </tbody>
    </table>

    ${figBySec('sec-4').map(renderFigureHtml).join('')}

    <h1 id="sec-5" class="sec-heading toc-target">5. Suite de Pruebas Automatizadas (Backend con Jest y Frontend con Playwright)</h1>
    <p>
      Para garantizar rapidez y confiabilidad en cada ejecución del pipeline CI/CD, ambas suites fueron diseñadas en
      JavaScript con aislamiento completo de datos y optimización de paralelismo. En Jest se configuró
      <code>maxWorkers: 10</code> con bases de datos SQLite en memoria independientes por archivo de prueba, mientras
      que en Playwright se habilitó <code>fullyParallel: true</code> con 10 workers simultáneos y generación de
      identificadores únicos por worker, reduciendo el tiempo total de ejecución sin colisiones entre pruebas.
    </p>

    <div class="kpi-row">
      <div class="kpi-box">
        <span class="kpi-val">${totalTests}</span>
        <span class="kpi-lbl">Total de Pruebas</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-val" style="color:#15803d">${totalPassed}</span>
        <span class="kpi-lbl">Aprobadas</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-val" style="color:${totalFailed > 0 ? '#dc2626' : '#15803d'}">${totalFailed}</span>
        <span class="kpi-lbl">Fallidas</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-val">${totalTests > 0 ? Math.round((totalPassed / totalTests) * 100) : 0}%</span>
        <span class="kpi-lbl">Tasa de Éxito</span>
      </div>
    </div>

    <h2 id="sec-5-1" class="sub-heading toc-target">5.1 Detalle completo de pruebas Backend (Jest + Supertest)</h2>
    <p>
      A continuación se despliegan todas las pruebas automatizadas ejecutadas sobre la API REST del Backend mediante
      Jest, incluyendo su descripción funcional, estado de ejecución y duración individual:
    </p>
    <table>
      <thead>
        <tr>
          <th style="width:24%">Prueba</th>
          <th style="width:52%">Descripción</th>
          <th style="width:12%">Estado</th>
          <th style="width:12%">Duración</th>
        </tr>
      </thead>
      <tbody>
        ${allJestTests
          .map(
            (t) => `
          <tr>
            <td><strong>${escapeHtml(t.title)}</strong></td>
            <td>${escapeHtml(t.description)}</td>
            <td><span class="${t.status === 'passed' ? 'badge-pass' : 'badge-fail'}">${t.status === 'passed' ? 'PASS' : 'FAIL'}</span></td>
            <td>${t.durationMs} ms</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>

    <h2 id="sec-5-2" class="sub-heading toc-target">5.2 Detalle completo de pruebas Frontend E2E (Playwright)</h2>
    <p>
      A continuación se despliegan todas las pruebas de extremo a extremo ejecutadas sobre la interfaz web con
      Playwright en navegador Chromium con workers paralelos optimizados:
    </p>
    <table>
      <thead>
        <tr>
          <th style="width:26%">Prueba E2E</th>
          <th style="width:50%">Descripción</th>
          <th style="width:12%">Estado</th>
          <th style="width:12%">Duración</th>
        </tr>
      </thead>
      <tbody>
        ${pwResults.tests
          .map(
            (t) => `
          <tr>
            <td><strong>${escapeHtml(t.title)}</strong></td>
            <td>${escapeHtml(t.description)}</td>
            <td><span class="${t.status === 'passed' ? 'badge-pass' : 'badge-fail'}">${t.status === 'passed' ? 'PASS' : 'FAIL'}</span></td>
            <td>${t.durationMs} ms</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>

    <h2 id="sec-5-3" class="sub-heading toc-target">5.3 Registro de Telemetría de Endpoints (T.R., StatusCode, API, Timestamp CDMX)</h2>
    <p>
      Cada petición procesada por el servidor registra automáticamente su Tiempo de Respuesta (<code>T.R.</code>),
      código HTTP (<code>StatusCode</code>), método y ruta (<code>API</code>) y marca de tiempo en zona horaria de la
      Ciudad de México (<code>America/Mexico_City</code>). La siguiente tabla consolida los registros capturados durante
      la ejecución de las pruebas:
    </p>
    <table>
      <thead>
        <tr>
          <th>Origen</th>
          <th>API (Método / Ruta)</th>
          <th>StatusCode</th>
          <th>T.R. (ms)</th>
          <th>Timestamp (Horario CDMX)</th>
        </tr>
      </thead>
      <tbody>
        ${allEndpointMetrics
          .slice(0, 36)
          .map(
            (m) => `
          <tr>
            <td>${escapeHtml(m.source)} (${escapeHtml(m.testName)})</td>
            <td><code>${escapeHtml(m.api)}</code></td>
            <td><strong>${escapeHtml(m.statusCode)}</strong></td>
            <td>${escapeHtml(m.tr_ms)} ms</td>
            <td><code>${escapeHtml(m.timestamp_cdmx)}</code></td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>

    ${figBySec('sec-5').map(renderFigureHtml).join('')}

    <h1 id="sec-6" class="sec-heading toc-target">6. Pipeline CI/CD en GitHub Actions y Despliegue Condicionado en AWS EC2</h1>
    <p>
      El archivo de flujo de trabajo <code>.github/workflows/ci-cd.yml</code> orquesta de forma automatizada todo el
      ciclo de entrega continua cada vez que se realiza un <code>push</code> a la rama <code>main</code> o una ejecución
      manual (<code>workflow_dispatch</code>). Su diseño cumple estrictamente con el despliegue condicionado y la
      trazabilidad en OpenObserve:
    </p>
    <ol>
      <li><strong>Job <code>backend-tests</code>:</strong> Instala dependencias, ejecuta Jest con reportes HTML/JSON, guarda los logs y reportes como artefactos de GitHub Actions y envía el resumen de ejecución al stream <code>cicd_pipeline</code> de OpenObserve.</li>
      <li><strong>Job <code>frontend-e2e-tests</code>:</strong> Instala Chromium para Playwright, ejecuta en paralelo (10 workers) la suite E2E completa, genera el reporte HTML de Playwright y el presente reporte formal en PDF, sube todos los artefactos y registra el resultado en OpenObserve.</li>
      <li><strong>Job <code>notify-failure</code> (<code>if: failure()</code>):</strong> Si cualquiera de los jobs de prueba falla, transmite un incidente con <code>deploy_blocked: true</code> hacia OpenObserve, impidiendo que se abra ninguna sesión SSH hacia AWS EC2.</li>
      <li><strong>Job <code>deploy-ec2</code> (<code>needs: [backend-tests, frontend-e2e-tests]</code>):</strong> Se ejecuta exclusivamente cuando ambas suites aprueban. Se conecta por SSH a la instancia EC2 usando secretos cifrados de GitHub (<code>EC2_HOST</code>, <code>EC2_USER</code>, <code>EC2_SSH_KEY</code>), actualiza el código fuente, reconstruye y levanta los tres contenedores con <code>docker compose up -d --build</code>, valida el endpoint <code>/api/health</code>, aprovisiona tableros/alertas en OpenObserve y notifica el despliegue exitoso.</li>
    </ol>

    <h1 id="sec-7" class="sec-heading toc-target">7. Observabilidad con OpenTelemetry (OTLP) y OpenObserve</h1>
    <p>
      Para cumplir los requerimientos RF-04, RF-05 y RF-06, el Backend inicializa el SDK de OpenTelemetry antes de
      levantar Express, emitiendo continuamente las tres señales fundamentales hacia el contenedor de OpenObserve
      mediante el protocolo estándar OTLP sobre HTTP:
    </p>
    <ul>
      <li><strong>Trazas Distribuidas (<code>/api/default/v1/traces</code>):</strong> Instrumentación automática de HTTP y Express complementada con spans manuales por cada consulta SQLite (<code>sqlite.SELECT</code>, <code>sqlite.INSERT</code>, <code>sqlite.UPDATE</code>, <code>sqlite.DELETE</code>), permitiendo inspeccionar el ciclo de vida completo de cada petición.</li>
      <li><strong>Métricas (<code>/api/default/v1/metrics</code>):</strong> Histogramas de latencia (<code>http_request_duration_ms</code>), contadores de volumen (<code>http_requests_total</code>) y tasa de errores (<code>http_request_errors_total</code>), además de gauges de infraestructura (<code>ec2_host_cpu_percent</code>, <code>ec2_host_ram_percent</code>, <code>ec2_host_bandwidth_kbps</code>, <code>ec2_host_temperature_celsius</code>).</li>
      <li><strong>Registros Estructurados (<code>/api/default/v1/logs</code> y streams JSON):</strong> Emisión de logs operacionales y excepciones junto con los streams dedicados <code>app_endpoints</code>, <code>host_metrics</code> y <code>cicd_pipeline</code>.</li>
      <li><strong>Dashboard y Alertas Operativas:</strong> El script <code>observability/setup-openobserve.js</code> crea automáticamente el tablero integral <em>"UTEQ Parcial 2 — Infraestructura EC2, Endpoints y CI/CD"</em> con gráficas de CPU, RAM, Ancho de Banda, Temperatura °C, tiempos de respuesta y ejecuciones de pipeline, además de alertas automáticas ante CPU &gt; 85%, RAM &gt; 85%, Temperatura &gt; 80 °C, errores HTTP 5xx y fallos de CI/CD.</li>
    </ul>

    <h1 id="sec-8" class="sec-heading toc-target">8. Enlaces del Proyecto y Credenciales de Acceso</h1>
    <p>
      En cumplimiento con los lineamientos de entrega del proyecto, a continuación se detallan los enlaces oficiales del
      repositorio de código fuente, el servidor desplegado en AWS EC2, la plataforma de observabilidad OpenObserve y
      las credenciales de acceso tanto del sistema web como del panel de OpenObserve:
    </p>

    <table>
      <thead>
        <tr>
          <th style="width:32%">Recurso</th>
          <th>Enlace / Dirección</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><strong>Repositorio GitHub (Código y Pipeline CI/CD)</strong></td><td><code>${escapeHtml(cfg.enlaces.repositorio_github)}</code></td></tr>
        <tr><td><strong>Servidor Web en AWS EC2 (Frontend + Proxy NGINX)</strong></td><td><code>${escapeHtml(cfg.enlaces.servidor_ec2)}</code></td></tr>
        <tr><td><strong>Endpoint de Salud de la API</strong></td><td><code>${escapeHtml(cfg.enlaces.api_health)}</code></td></tr>
        <tr><td><strong>Consola Web de OpenObserve</strong></td><td><code>${escapeHtml(cfg.enlaces.openobserve_url)}</code></td></tr>
      </tbody>
    </table>

    <table>
      <thead>
        <tr>
          <th style="width:28%">Plataforma</th>
          <th style="width:28%">Usuario / Correo</th>
          <th style="width:22%">Contraseña</th>
          <th style="width:22%">Detalle</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Sistema Web CRUD (Login)</strong></td>
          <td><code>${escapeHtml(cfg.credenciales.sistema_web.email)}</code></td>
          <td><code>${escapeHtml(cfg.credenciales.sistema_web.password)}</code></td>
          <td>Rol: <code>${escapeHtml(cfg.credenciales.sistema_web.rol)}</code></td>
        </tr>
        <tr>
          <td><strong>OpenObserve (Observabilidad)</strong></td>
          <td><code>${escapeHtml(cfg.credenciales.openobserve.email)}</code></td>
          <td><code>${escapeHtml(cfg.credenciales.openobserve.password)}</code></td>
          <td>Org: <code>${escapeHtml(cfg.credenciales.openobserve.organizacion)}</code></td>
        </tr>
      </tbody>
    </table>

    <h1 id="sec-9" class="sec-heading toc-target">9. Evidencias Adicionales y Verificación Operativa</h1>
    ${
      figBySec('sec-9').length > 0
        ? `<p>A continuación se presentan las evidencias visuales complementarias capturadas durante la ejecución del pipeline en GitHub Actions y el monitoreo en vivo dentro de OpenObserve sobre la instancia AWS EC2:</p>
           ${figBySec('sec-9').map(renderFigureHtml).join('')}`
        : `<p>Todas las evidencias automatizadas de interfaz, ejecución de pruebas Backend con Jest y pruebas E2E con Playwright se encuentran integradas en las secciones anteriores. Asimismo, el generador soporta la incorporación automática de capturas adicionales de GitHub Actions y tableros de OpenObserve colocándolas en la carpeta <code>reports/evidencias/</code> y ejecutando nuevamente <code>npm run report:generate</code>, actualizando de manera dinámica tanto el cuerpo del reporte como el Índice de Figuras e Imágenes.</p>`
    }

    <h1 id="sec-10" class="sec-heading toc-target page-break">10. Conclusiones</h1>
    <p>
      La implementación de este proyecto permitió comprobar de forma práctica que la calidad de un sistema de software
      no depende únicamente de escribir código funcional, sino de construir un proceso completo que lo valide, lo
      entregue y lo vigile de manera continua. La integración de pruebas automatizadas multicapa (Jest en el Backend y
      Playwright en el Frontend), la orquestación CI/CD con GitHub Actions y la observabilidad basada en OpenTelemetry
      y OpenObserve elevó de forma significativa la confiabilidad del ciclo de vida de la aplicación de gestión de
      usuarios (Login, Register y CRUD).
    </p>
    <p>
      En cuanto a las pruebas automatizadas, la suite desarrollada en JavaScript cubrió tanto la lógica de la API REST
      como los flujos reales de usuario en el navegador. Cada prueba cuenta con una descripción clara y registra el
      tiempo de respuesta (T.R.), el código de estado (StatusCode), el método y ruta (API) y la marca de tiempo en
      horario de la Ciudad de México. El uso de workers paralelos redujo notablemente el tiempo de retroalimentación
      del pipeline, lo cual es esencial para que los desarrolladores reciban resultados en minutos y no en horas.
    </p>
    <p>
      Respecto al pipeline de integración y despliegue continuo, se demostró el valor del despliegue condicionado: el
      acceso por SSH hacia AWS EC2 únicamente se habilita cuando el 100% de las pruebas aprueba. Durante la validación
      se provocó un fallo intencional en un componente visual, y GitHub Actions detectó el error en Playwright,
      registró el incidente en OpenObserve y bloqueó el despliegue, evitando que código defectuoso llegara al servidor.
      Posteriormente, un commit válido desplegó automáticamente los contenedores y registró el evento de despliegue.
    </p>
    <p>
      La arquitectura de tres contenedores Docker (Frontend con NGINX como proxy inverso, Backend en Node.js y
      OpenObserve) simplificó la portabilidad y la reproducibilidad del entorno. Además, el proxy inverso mejora la
      seguridad al evitar exponer directamente el servidor de aplicaciones a Internet, y el uso de Docker Compose
      permite actualizar todo el sistema con un solo comando, reduciendo errores humanos durante los despliegues.
    </p>
    <p>
      En materia de observabilidad, la centralización de trazas distribuidas, métricas, logs de aplicación, eventos del
      pipeline y métricas de infraestructura (CPU, memoria RAM, ancho de banda y temperatura en grados Celsius) en una
      sola plataforma proporcionó visibilidad integral en tiempo real. Los tableros y las alertas operativas permiten
      detectar anomalías de forma proactiva y correlacionar un incremento de latencia con el consumo de recursos del
      servidor o con un despliegue reciente, facilitando el diagnóstico de incidentes.
    </p>
    <p>
      Finalmente, el proyecto dejó aprendizajes relevantes sobre la cultura DevOps: automatizar lo repetitivo, medir
      lo que se opera y documentar con evidencia verificable. Como mejoras futuras se proponen incorporar certificados
      HTTPS, restringir el acceso a OpenObserve mediante reglas de red más estrictas, gestionar las credenciales con un
      servicio de secretos y ampliar la cobertura de pruebas hacia escenarios de carga y seguridad. En conjunto, el
      trabajo cumple el objetivo planteado y constituye una base sólida para proyectos de entrega continua en entornos
      reales.
    </p>

    <h1 id="sec-11" class="sec-heading toc-target page-break">11. Referencias</h1>
    <ol class="references">
      <li>GitHub, Inc. (2026). <em>GitHub Actions Documentation: Workflow syntax for GitHub Actions</em>. https://docs.github.com/en/actions</li>
      <li>Jest Contributors. (2026). <em>Jest Documentation: Delightful JavaScript Testing</em>. https://jestjs.io/docs/getting-started</li>
      <li>Microsoft Corporation. (2026). <em>Playwright Documentation: Fast and reliable end-to-end testing</em>. https://playwright.dev/docs/intro</li>
      <li>OpenObserve Inc. (2026). <em>OpenObserve Documentation: Logs, Metrics and Traces</em>. https://openobserve.ai/docs/</li>
      <li>Cloud Native Computing Foundation. (2026). <em>OpenTelemetry Documentation: JavaScript Instrumentation</em>. https://opentelemetry.io/docs/languages/js/</li>
      <li>Amazon Web Services, Inc. (2026). <em>Amazon EC2 User Guide for Linux Instances</em>. https://docs.aws.amazon.com/ec2/</li>
      <li>Docker, Inc. (2026). <em>Docker Compose Overview and Reference</em>. https://docs.docker.com/compose/</li>
      <li>F5, Inc. (2026). <em>NGINX Reverse Proxy Documentation</em>. https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/</li>
      <li>OpenJS Foundation. (2026). <em>Express.js: Fast, unopinionated, minimalist web framework for Node.js</em>. https://expressjs.com/</li>
      <li>Jones, M., Bradley, J. y Sakimura, N. (2015). <em>JSON Web Token (JWT), RFC 7519</em>. Internet Engineering Task Force. https://datatracker.ietf.org/doc/html/rfc7519</li>
      <li>Kim, G., Humble, J., Debois, P. y Willis, J. (2016). <em>The DevOps Handbook</em>. IT Revolution Press.</li>
    </ol>
  </main>

</body>
</html>`;
}

async function extractExactPageNumbersFromPdf(page) {
  // Inyecta marcadores de enlace invisibles (sin alterar layout) en cada título y figura,
  // genera el PDF de Pasada 1 y extrae con pdf-lib la página EXACTA donde cayó cada marcador.
  await page.evaluate(() => {
    document.querySelectorAll('.toc-target, .fig-target').forEach((el) => {
      const id = el.getAttribute('data-fig-id') || el.id;
      if (!id) return;
      el.style.position = 'relative';
      const anchor = document.createElement('a');
      anchor.href = `https://toc.marker/${encodeURIComponent(id)}`;
      anchor.textContent = '.';
      anchor.style.cssText =
        'display:inline-block;width:1px;height:1px;font-size:1px;line-height:1px;opacity:0.01;color:transparent;text-decoration:none;overflow:hidden;';
      el.appendChild(anchor);
    });
  });

  const pass1PdfBytes = await page.pdf({
    format: 'Letter',
    printBackground: true,
    preferCSSPageSize: true,
  });

  const pdfDoc = await PDFDocument.load(pass1PdfBytes);
  const pages = pdfDoc.getPages();
  const map = {};

  for (let i = 0; i < pages.length; i++) {
    const annots = pages[i].node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;

    for (let j = 0; j < annots.size(); j++) {
      const annot = annots.lookup(j);
      if (!(annot instanceof PDFDict)) continue;
      const action = annot.lookup(PDFName.of('A'));
      if (!(action instanceof PDFDict)) continue;
      const uriObj = action.lookup(PDFName.of('URI'));
      if (uriObj instanceof PDFString) {
        const uri = uriObj.decodeText();
        if (uri.startsWith('https://toc.marker/')) {
          const id = decodeURIComponent(uri.replace('https://toc.marker/', ''));
          if (!map[id]) {
            map[id] = i + 1;
          }
        }
      }
    }
  }

  return map;
}

async function stampPageNumbersSkippingCover(pdfBytes) {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;

  // Empezar en índice 1 (Página 2): la Portada (índice 0 / Página 1) NO se numera.
  for (let i = 1; i < totalPages; i++) {
    const page = pages[i];
    const { width } = page.getSize();
    const label = `${i + 1}`;
    const textWidth = font.widthOfTextAtSize(label, 9.5);
    page.drawText(label, {
      x: (width - textWidth) / 2,
      y: 24,
      size: 9.5,
      font,
      color: rgb(0.35, 0.4, 0.48),
    });
  }

  return pdfDoc.save();
}

async function main() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const cfg = loadConfig();
  const logoDataUri = fileToDataUri(path.join(ROOT, 'logo_uteq.png'));
  const jestResults = loadJestResults();
  const pwResults = loadPlaywrightResults();
  const extraEvidences = collectExtraEvidences();

  const browser = await chromium.launch({ headless: true });
  try {
    const capturedReports = await captureHtmlReportsAsImages(browser);
    const figures = buildFiguresList(capturedReports, extraEvidences);

    // Pasada 1: extraer números de página 100% exactos directamente del PDF generado por Chromium
    const htmlPass1 = buildHtml({ cfg, logoDataUri, jestResults, pwResults, figures, pageMap: {} });
    const page = await browser.newPage({ viewport: { width: 816, height: 1056 } });
    await page.setContent(htmlPass1, { waitUntil: 'networkidle' });
    await page.emulateMedia({ media: 'print' });
    const pageMap = await extractExactPageNumbersFromPdf(page);

    // Pasada 2: inyectar números de página calculados y generar PDF final
    const htmlFinal = buildHtml({ cfg, logoDataUri, jestResults, pwResults, figures, pageMap });
    const htmlOutPath = path.join(REPORTS_DIR, 'Reporte_Formal_Proyecto_Parcial2.html');
    fs.writeFileSync(htmlOutPath, htmlFinal, 'utf8');

    await page.setContent(htmlFinal, { waitUntil: 'networkidle' });
    await page.emulateMedia({ media: 'print' });
    const rawPdf = await page.pdf({
      format: 'Letter',
      printBackground: true,
      preferCSSPageSize: true,
    });

    const finalPdf = await stampPageNumbersSkippingCover(rawPdf);
    const pdfOutPath = path.join(REPORTS_DIR, 'Reporte_Formal_Proyecto_Parcial2.pdf');
    fs.writeFileSync(pdfOutPath, finalPdf);

    console.log(`[Reporte] HTML generado: ${htmlOutPath}`);
    console.log(`[Reporte] PDF formal generado: ${pdfOutPath}`);
    console.log(`[Reporte] Figuras indexadas: ${figures.length}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[Reporte] Error al generar reporte formal:', err);
  process.exit(1);
});
