/**
 * Script de aprovisionamiento automático de OpenObserve (RF-05 y RF-06):
 * 1. Crea/actualiza el Dashboard completo con 7 paneles (CPU, RAM, Ancho de Banda, Temperatura °C, Endpoints y CI/CD).
 * 2. Crea destino de notificaciones y configura 5 Alertas Operativas automáticas (API v2).
 */

const fs = require('fs');
const path = require('path');

const OPENOBSERVE_URL = (process.env.OPENOBSERVE_URL || 'http://localhost:5080').replace(/\/+$/, '');
const OPENOBSERVE_ORG = process.env.OPENOBSERVE_ORG || 'default';
const OPENOBSERVE_USER = process.env.OPENOBSERVE_USER || 'admin@uteq.edu.mx';
const OPENOBSERVE_PASSWORD = process.env.OPENOBSERVE_PASSWORD || 'OpenObserve2026!';
const ALERT_WEBHOOK_URL = process.env.ALERT_WEBHOOK_URL || 'https://httpbin.org/post';
const AUTH_HEADER = `Basic ${Buffer.from(`${OPENOBSERVE_USER}:${OPENOBSERVE_PASSWORD}`).toString('base64')}`;

async function o2Fetch(endpoint, options = {}) {
  const res = await fetch(`${OPENOBSERVE_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: AUTH_HEADER,
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, body: text };
}

async function seedInitialStreams() {
  const now = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date()) + ' CST (CDMX)';

  await o2Fetch(`/api/${OPENOBSERVE_ORG}/cicd_pipeline/_json`, {
    method: 'POST',
    body: JSON.stringify([
      {
        event_type: 'observability_init',
        status: 'initialized',
        branch: 'main',
        actor: 'setup-script',
        commit_sha: 'init',
        deploy_blocked: false,
        timestamp_cdmx: now,
      },
    ]),
  });
}

async function provisionDashboard() {
  const dashboardPath = path.join(__dirname, 'openobserve-dashboard.json');
  const dashboardJson = JSON.parse(fs.readFileSync(dashboardPath, 'utf8'));

  // Eliminar tableros anteriores con el mismo título para evitar duplicados vacíos
  const listRes = await o2Fetch(`/api/${OPENOBSERVE_ORG}/dashboards`);
  if (listRes.ok) {
    try {
      const parsed = JSON.parse(listRes.body);
      for (const item of parsed.dashboards || []) {
        const meta = item.v8 || item.v2 || item.v1 || {};
        if (meta.title === dashboardJson.title && meta.dashboardId) {
          await o2Fetch(`/api/${OPENOBSERVE_ORG}/dashboards/${meta.dashboardId}`, { method: 'DELETE' });
        }
      }
    } catch (_) {
      // ignore parse errors
    }
  }

  const res = await o2Fetch(`/api/${OPENOBSERVE_ORG}/dashboards`, {
    method: 'POST',
    body: JSON.stringify(dashboardJson),
  });

  if (res.ok) {
    console.log(`[OpenObserve] Dashboard "${dashboardJson.title}" creado con ${dashboardJson.panels.length} paneles.`);
  } else {
    console.warn(`[OpenObserve] Respuesta al crear dashboard (HTTP ${res.status}): ${res.body.slice(0, 260)}`);
  }
}

async function ensureAlertDestination() {
  const destName = 'uteq-webhook-alertas';
  const res = await o2Fetch(`/api/${OPENOBSERVE_ORG}/alerts/destinations`, {
    method: 'POST',
    body: JSON.stringify({
      name: destName,
      url: ALERT_WEBHOOK_URL,
      method: 'post',
      template: 'o2_default_content',
      headers: {},
      skip_tls_verify: true,
    }),
  });
  if (res.ok || res.status === 409) {
    console.log(`[OpenObserve] Destino de alertas listo: ${destName}`);
  } else {
    console.log(`[OpenObserve] Destino ${destName} -> HTTP ${res.status}: ${res.body.slice(0, 200)}`);
  }
  return destName;
}

async function provisionAlerts() {
  const destName = await ensureAlertDestination();

  const existing = new Set();
  const listRes = await o2Fetch(`/api/v2/${OPENOBSERVE_ORG}/alerts`);
  if (listRes.ok) {
    try {
      const data = JSON.parse(listRes.body);
      for (const a of data.list || []) existing.add(a.name);
    } catch (_) {}
  }

  const alerts = [
    {
      name: 'alerta-cpu-alta-ec2',
      description: 'Se activa cuando el uso promedio de CPU en EC2 supera 85%',
      stream_name: 'host_metrics',
      sql: 'SELECT avg(cpu_percent) AS cpu_avg FROM "host_metrics"',
      operator: '>',
      threshold: 85,
    },
    {
      name: 'alerta-ram-alta-ec2',
      description: 'Se activa cuando el uso promedio de memoria RAM en EC2 supera 85%',
      stream_name: 'host_metrics',
      sql: 'SELECT avg(ram_percent) AS ram_avg FROM "host_metrics"',
      operator: '>',
      threshold: 85,
    },
    {
      name: 'alerta-temperatura-alta-ec2',
      description: 'Se activa cuando la temperatura del servidor EC2 supera 75 °C',
      stream_name: 'host_metrics',
      sql: 'SELECT max(temperature_c) AS temp_max FROM "host_metrics"',
      operator: '>',
      threshold: 75,
    },
    {
      name: 'alerta-errores-http-5xx',
      description: 'Se activa cuando se detectan errores HTTP 5xx en los endpoints de la aplicación',
      stream_name: 'app_endpoints',
      sql: 'SELECT count(*) AS errors_5xx FROM "app_endpoints" WHERE status_code >= 500',
      operator: '>=',
      threshold: 1,
    },
    {
      name: 'alerta-fallo-pipeline-cicd',
      description: 'Se activa cuando GitHub Actions detecta un fallo de pruebas y bloquea el despliegue en EC2',
      stream_name: 'cicd_pipeline',
      sql: 'SELECT count(*) AS failed_runs FROM "cicd_pipeline" WHERE status = \'failed\' OR deploy_blocked = true',
      operator: '>=',
      threshold: 1,
    },
  ];

  for (const a of alerts) {
    if (existing.has(a.name)) {
      console.log(`[OpenObserve] Alerta ya existente: ${a.name}`);
      continue;
    }

    const payload = {
      name: a.name,
      description: a.description,
      stream_type: 'logs',
      stream_name: a.stream_name,
      is_real_time: false,
      query_condition: {
        type: 'sql',
        sql: a.sql,
        conditions: null,
        vrl_function: null,
        promql: null,
        promql_condition: null,
        aggregation: null,
        multi_time_range: [],
      },
      trigger_condition: {
        period: 5,
        operator: a.operator,
        threshold: a.threshold,
        frequency: 5,
        cron: '',
        frequency_type: 'minutes',
        silence: 10,
        timezone: 'America/Mexico_City',
        tolerance_in_secs: 0,
        align_time: false,
      },
      destinations: [destName],
      enabled: true,
      folder_id: 'default',
    };

    const res = await o2Fetch(`/api/v2/${OPENOBSERVE_ORG}/alerts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      console.log(`[OpenObserve] Alerta creada: ${a.name}`);
    } else {
      console.log(`[OpenObserve] Alerta ${a.name} -> HTTP ${res.status}: ${res.body.slice(0, 200)}`);
    }
  }
}

async function main() {
  console.log(`[OpenObserve] Conectando a ${OPENOBSERVE_URL} (org: ${OPENOBSERVE_ORG})...`);
  try {
    await seedInitialStreams();
    await provisionDashboard();
    await provisionAlerts();
    console.log('[OpenObserve] Aprovisionamiento finalizado.');
  } catch (err) {
    console.error('[OpenObserve] No se pudo conectar a OpenObserve:', err.message);
    process.exitCode = 0;
  }
}

main();
