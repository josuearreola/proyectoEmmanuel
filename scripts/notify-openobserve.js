/**
 * Script invocado desde GitHub Actions para transmitir a OpenObserve (vía HTTP/JSON)
 * la trazabilidad de cada ejecución de pruebas (éxito/fallo, commit, rama, usuario)
 * y los eventos de bloqueo o despliegue en AWS EC2 (RF-03).
 */

const fs = require('fs');
const path = require('path');

function getCdmxNow() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const m = {};
  for (const p of parts) if (p.type !== 'literal') m[p.type] = p.value;
  const hour = m.hour === '24' ? '00' : m.hour;
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  return `${m.year}-${m.month}-${m.day} ${hour}:${m.minute}:${m.second}.${ms} CST (CDMX)`;
}

function readTestStats(kind) {
  try {
    if (kind === 'test_backend') {
      const p = path.join(process.cwd(), 'reports', 'jest-results.json');
      if (fs.existsSync(p)) {
        const d = JSON.parse(fs.readFileSync(p, 'utf8'));
        return {
          tests_total: d.total || 0,
          tests_passed: d.passed || 0,
          tests_failed: d.failed || 0,
        };
      }
    }
    if (kind === 'test_e2e') {
      const p = path.join(process.cwd(), 'reports', 'playwright-results.json');
      if (fs.existsSync(p)) {
        const d = JSON.parse(fs.readFileSync(p, 'utf8'));
        return {
          tests_total: d.total || 0,
          tests_passed: d.passed || 0,
          tests_failed: d.failed || 0,
        };
      }
    }
  } catch {
    // Continuar con valores por defecto
  }
  return { tests_total: null, tests_passed: null, tests_failed: null };
}

async function main() {
  const eventType = process.argv[2] || 'pipeline_event';
  const status = process.argv[3] || 'unknown';
  const deployBlocked = process.argv[4] === 'true';

  const baseUrl = (process.env.OPENOBSERVE_URL || '').replace(/\/+$/, '');
  const org = process.env.OPENOBSERVE_ORG || 'default';
  const user = process.env.OPENOBSERVE_USER || 'admin@uteq.edu.mx';
  const pass = process.env.OPENOBSERVE_PASSWORD || 'Complexpass#123';

  const stats = readTestStats(eventType);

  const payload = {
    event_type: eventType,
    status,
    deploy_blocked: deployBlocked,
    commit_sha: (process.env.GITHUB_SHA || 'local').slice(0, 12),
    commit_full_sha: process.env.GITHUB_SHA || 'local',
    branch: process.env.GITHUB_REF_NAME || 'main',
    actor: process.env.GITHUB_ACTOR || 'local-user',
    repository: process.env.GITHUB_REPOSITORY || 'proyecto-parcial2',
    workflow: process.env.GITHUB_WORKFLOW || 'CI/CD Pipeline',
    run_id: process.env.GITHUB_RUN_ID || '0',
    run_number: process.env.GITHUB_RUN_NUMBER || '0',
    ec2_host: process.env.EC2_HOST || 'not-configured',
    timestamp_cdmx: getCdmxNow(),
    ...stats,
  };

  console.log('[CI/CD -> OpenObserve] Evento generado:', JSON.stringify(payload, null, 2));

  if (!baseUrl) {
    console.warn('[CI/CD -> OpenObserve] OPENOBSERVE_URL no configurado en Secrets. Se omitió envío remoto.');
    return;
  }

  const endpoint = `${baseUrl}/api/${org}/cicd_pipeline/_json`;
  const auth = `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: auth,
      },
      body: JSON.stringify([payload]),
    });

    if (res.ok) {
      console.log(`[CI/CD -> OpenObserve] Registro enviado correctamente (HTTP ${res.status}).`);
    } else {
      const txt = await res.text().catch(() => '');
      console.warn(`[CI/CD -> OpenObserve] OpenObserve respondió HTTP ${res.status}: ${txt.slice(0, 200)}`);
    }
  } catch (err) {
    console.warn(`[CI/CD -> OpenObserve] Error de red al contactar ${endpoint}: ${err.message}`);
  }
}

main();
