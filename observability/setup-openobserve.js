/**
 * Script de aprovisionamiento automático de OpenObserve (RF-05 y RF-06):
 * 1. Importa el Dashboard completo (CPU, RAM, Ancho de Banda, Temperatura °C, Endpoints y CI/CD).
 * 2. Configura Alertas Operativas automáticas (CPU alta, RAM alta, Temperatura alta, Errores 5xx, Fallo CI/CD).
 */

const fs = require('fs');
const path = require('path');

const OPENOBSERVE_URL = (process.env.OPENOBSERVE_URL || 'http://localhost:5080').replace(/\/+$/, '');
const OPENOBSERVE_ORG = process.env.OPENOBSERVE_ORG || 'default';
const OPENOBSERVE_USER = process.env.OPENOBSERVE_USER || 'admin@uteq.edu.mx';
const OPENOBSERVE_PASSWORD = process.env.OPENOBSERVE_PASSWORD || 'Complexpass#123';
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
  const now = new Date().toISOString();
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

  const res = await o2Fetch(`/api/${OPENOBSERVE_ORG}/dashboards`, {
    method: 'POST',
    body: JSON.stringify(dashboardJson),
  });

  if (res.ok) {
    console.log('[OpenObserve] Dashboard creado/actualizado exitosamente.');
  } else {
    console.warn(`[OpenObserve] Respuesta al crear dashboard (HTTP ${res.status}): ${res.body.slice(0, 200)}`);
  }
}

async function provisionAlerts() {
  const alerts = [
    {
      name: 'alerta-cpu-alta-ec2',
      stream_type: 'logs',
      stream_name: 'host_metrics',
      is_real_time: false,
      query_condition: {
        type: 'sql',
        sql: 'SELECT avg(cpu_percent) AS cpu_avg FROM "host_metrics"',
        conditions: [{ column: 'cpu_avg', operator: '>', value: 85 }],
      },
      trigger_condition: {
        period: 5,
        operator: '>=',
        threshold: 1,
        frequency: 5,
        cron: '',
        frequency_type: 'minutes',
        silence: 10,
        timezone: 'America/Mexico_City',
      },
      destinations: [],
      enabled: true,
    },
    {
      name: 'alerta-ram-alta-ec2',
      stream_type: 'logs',
      stream_name: 'host_metrics',
      is_real_time: false,
      query_condition: {
        type: 'sql',
        sql: 'SELECT avg(ram_percent) AS ram_avg FROM "host_metrics"',
        conditions: [{ column: 'ram_avg', operator: '>', value: 85 }],
      },
      trigger_condition: {
        period: 5,
        operator: '>=',
        threshold: 1,
        frequency: 5,
        cron: '',
        frequency_type: 'minutes',
        silence: 10,
        timezone: 'America/Mexico_City',
      },
      destinations: [],
      enabled: true,
    },
    {
      name: 'alerta-temperatura-alta-ec2',
      stream_type: 'logs',
      stream_name: 'host_metrics',
      is_real_time: false,
      query_condition: {
        type: 'sql',
        sql: 'SELECT max(temperature_c) AS temp_max FROM "host_metrics"',
        conditions: [{ column: 'temp_max', operator: '>', value: 80 }],
      },
      trigger_condition: {
        period: 5,
        operator: '>=',
        threshold: 1,
        frequency: 5,
        cron: '',
        frequency_type: 'minutes',
        silence: 10,
        timezone: 'America/Mexico_City',
      },
      destinations: [],
      enabled: true,
    },
    {
      name: 'alerta-errores-http-5xx',
      stream_type: 'logs',
      stream_name: 'app_endpoints',
      is_real_time: false,
      query_condition: {
        type: 'sql',
        sql: 'SELECT count(*) AS errors_5xx FROM "app_endpoints" WHERE status_code >= 500',
        conditions: [{ column: 'errors_5xx', operator: '>=', value: 1 }],
      },
      trigger_condition: {
        period: 5,
        operator: '>=',
        threshold: 1,
        frequency: 5,
        cron: '',
        frequency_type: 'minutes',
        silence: 5,
        timezone: 'America/Mexico_City',
      },
      destinations: [],
      enabled: true,
    },
    {
      name: 'alerta-fallo-pipeline-cicd',
      stream_type: 'logs',
      stream_name: 'cicd_pipeline',
      is_real_time: false,
      query_condition: {
        type: 'sql',
        sql: 'SELECT count(*) AS failed_runs FROM "cicd_pipeline" WHERE status = \'failed\' OR deploy_blocked = true',
        conditions: [{ column: 'failed_runs', operator: '>=', value: 1 }],
      },
      trigger_condition: {
        period: 5,
        operator: '>=',
        threshold: 1,
        frequency: 5,
        cron: '',
        frequency_type: 'minutes',
        silence: 5,
        timezone: 'America/Mexico_City',
      },
      destinations: [],
      enabled: true,
    },
  ];

  for (const alert of alerts) {
    const res = await o2Fetch(`/api/${OPENOBSERVE_ORG}/alerts`, {
      method: 'POST',
      body: JSON.stringify(alert),
    });
    if (res.ok) {
      console.log(`[OpenObserve] Alerta creada: ${alert.name}`);
    } else {
      console.log(`[OpenObserve] Alerta ${alert.name} -> HTTP ${res.status} (puede ya existir o requerir destino).`);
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
    process.exitCode = 0; // No romper el deploy si OpenObserve aún está arrancando
  }
}

main();
