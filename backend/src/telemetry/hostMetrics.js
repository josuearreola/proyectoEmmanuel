/**
 * Recolector de Métricas de Infraestructura del Servidor EC2 (RF-05).
 * Recolecta:
 *  - CPU (%)
 *  - Memoria RAM (%, usada MB, total MB)
 *  - Ancho de Banda de Red (RX KB/s, TX KB/s, Total KB/s)
 *  - Temperatura del Servidor (°C)
 *
 * Lee directamente /host/proc y /host/sys (montados en Docker desde el host EC2),
 * con respaldo nativo multiplataforma para ejecución local / VMs virtualizadas.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { meter, sendToOpenObserveStream, isTelemetryEnabled } = require('./otel');
const { getCdmxIso, getCdmxTimestamp } = require('../utils/time');

const PROC_ROOT = fs.existsSync('/host/proc') ? '/host/proc' : '/proc';
const SYS_ROOT = fs.existsSync('/host/sys') ? '/host/sys' : '/sys';

let prevCpuSample = null;
let prevNetSample = null;
let lastEstimatedTemp = 42.0;
let appBytesTransferred = { rx: 0, tx: 0 };
let latestSnapshot = null;
let intervalHandle = null;

function trackAppTraffic(rxBytes = 0, txBytes = 0) {
  appBytesTransferred.rx += Number(rxBytes) || 0;
  appBytesTransferred.tx += Number(txBytes) || 0;
}

function readCpuPercent() {
  try {
    const statPath = path.join(PROC_ROOT, 'stat');
    if (fs.existsSync(statPath)) {
      const firstLine = fs.readFileSync(statPath, 'utf8').split('\n')[0];
      const parts = firstLine.trim().split(/\s+/).slice(1).map(Number);
      const idle = (parts[3] || 0) + (parts[4] || 0);
      const total = parts.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);

      if (prevCpuSample) {
        const deltaTotal = total - prevCpuSample.total;
        const deltaIdle = idle - prevCpuSample.idle;
        prevCpuSample = { total, idle };
        if (deltaTotal > 0) {
          return Number((((deltaTotal - deltaIdle) / deltaTotal) * 100).toFixed(2));
        }
      }
      prevCpuSample = { total, idle };
    }
  } catch (_) {
    // Fallback to os.cpus()
  }

  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const key of Object.keys(cpu.times)) {
      total += cpu.times[key];
    }
    idle += cpu.times.idle;
  }

  if (prevCpuSample && prevCpuSample.osFallback) {
    const deltaTotal = total - prevCpuSample.total;
    const deltaIdle = idle - prevCpuSample.idle;
    prevCpuSample = { total, idle, osFallback: true };
    if (deltaTotal > 0) {
      return Number((((deltaTotal - deltaIdle) / deltaTotal) * 100).toFixed(2));
    }
  }
  prevCpuSample = { total, idle, osFallback: true };
  const loadAvg = os.loadavg()[0] || 0;
  const approx = Math.min(100, (loadAvg / Math.max(1, cpus.length)) * 100);
  return Number(approx.toFixed(2));
}

function readMemoryStats() {
  try {
    const meminfoPath = path.join(PROC_ROOT, 'meminfo');
    if (fs.existsSync(meminfoPath)) {
      const content = fs.readFileSync(meminfoPath, 'utf8');
      const totalMatch = content.match(/^MemTotal:\s+(\d+)\s+kB/m);
      const availMatch = content.match(/^MemAvailable:\s+(\d+)\s+kB/m);
      if (totalMatch && availMatch) {
        const totalKb = Number(totalMatch[1]);
        const availKb = Number(availMatch[1]);
        const usedKb = Math.max(0, totalKb - availKb);
        const totalMb = Number((totalKb / 1024).toFixed(2));
        const usedMb = Number((usedKb / 1024).toFixed(2));
        const percent = Number(((usedKb / totalKb) * 100).toFixed(2));
        return { ram_percent: percent, ram_used_mb: usedMb, ram_total_mb: totalMb };
      }
    }
  } catch (_) {
    // fallback below
  }

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  return {
    ram_percent: Number(((usedMem / totalMem) * 100).toFixed(2)),
    ram_used_mb: Number((usedMem / (1024 * 1024)).toFixed(2)),
    ram_total_mb: Number((totalMem / (1024 * 1024)).toFixed(2)),
  };
}

function readBandwidthStats() {
  const now = Date.now();
  try {
    const netPath = path.join(PROC_ROOT, 'net', 'dev');
    if (fs.existsSync(netPath)) {
      const lines = fs.readFileSync(netPath, 'utf8').split('\n').slice(2);
      let rxBytes = 0;
      let txBytes = 0;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('lo:')) continue;
        const [ifacePart, statsPart] = trimmed.split(':');
        if (!ifacePart || !statsPart) continue;
        const cols = statsPart.trim().split(/\s+/).map(Number);
        if (cols.length >= 9) {
          rxBytes += cols[0] || 0;
          txBytes += cols[8] || 0;
        }
      }

      if (prevNetSample && prevNetSample.source === 'proc') {
        const elapsedSec = Math.max(0.5, (now - prevNetSample.ts) / 1000);
        const rxKbps = Number((Math.max(0, rxBytes - prevNetSample.rx) / 1024 / elapsedSec).toFixed(2));
        const txKbps = Number((Math.max(0, txBytes - prevNetSample.tx) / 1024 / elapsedSec).toFixed(2));
        prevNetSample = { ts: now, rx: rxBytes, tx: txBytes, source: 'proc' };
        return {
          bandwidth_rx_kbps: rxKbps,
          bandwidth_tx_kbps: txKbps,
          bandwidth_total_kbps: Number((rxKbps + txKbps).toFixed(2)),
        };
      }
      prevNetSample = { ts: now, rx: rxBytes, tx: txBytes, source: 'proc' };
      return { bandwidth_rx_kbps: 0, bandwidth_tx_kbps: 0, bandwidth_total_kbps: 0 };
    }
  } catch (_) {
    // fallback below
  }

  // Fallback for Windows / non-proc environments using app-level traffic counters
  const elapsedSec = prevNetSample ? Math.max(0.5, (now - prevNetSample.ts) / 1000) : 1;
  const rxDelta = Math.max(0, appBytesTransferred.rx - (prevNetSample?.rx || 0));
  const txDelta = Math.max(0, appBytesTransferred.tx - (prevNetSample?.tx || 0));
  prevNetSample = { ts: now, rx: appBytesTransferred.rx, tx: appBytesTransferred.tx, source: 'app' };

  const rxKbps = Number((rxDelta / 1024 / elapsedSec).toFixed(2));
  const txKbps = Number((txDelta / 1024 / elapsedSec).toFixed(2));
  return {
    bandwidth_rx_kbps: rxKbps,
    bandwidth_tx_kbps: txKbps,
    bandwidth_total_kbps: Number((rxKbps + txKbps).toFixed(2)),
  };
}

function readTemperatureCelsius(cpuPercent) {
  // 1. Intentar leer sensores térmicos físicos del host (/sys/class/thermal)
  try {
    const thermalDir = path.join(SYS_ROOT, 'class', 'thermal');
    if (fs.existsSync(thermalDir)) {
      const zones = fs.readdirSync(thermalDir).filter((d) => d.startsWith('thermal_zone'));
      const temps = [];
      for (const zone of zones) {
        const tempFile = path.join(thermalDir, zone, 'temp');
        if (fs.existsSync(tempFile)) {
          const raw = Number(fs.readFileSync(tempFile, 'utf8').trim());
          if (Number.isFinite(raw) && raw > 0) {
            const celsius = raw > 1000 ? raw / 1000 : raw;
            if (celsius > 10 && celsius < 120) {
              temps.push(celsius);
            }
          }
        }
      }
      if (temps.length > 0) {
        const avg = temps.reduce((a, b) => a + b, 0) / temps.length;
        return { temperature_c: Number(avg.toFixed(2)), temp_source: 'hardware_sensor' };
      }
    }
  } catch (_) {
    // fallback below
  }

  // 2. Intentar hwmon
  try {
    const hwmonDir = path.join(SYS_ROOT, 'class', 'hwmon');
    if (fs.existsSync(hwmonDir)) {
      const dirs = fs.readdirSync(hwmonDir);
      for (const d of dirs) {
        const tempFile = path.join(hwmonDir, d, 'temp1_input');
        if (fs.existsSync(tempFile)) {
          const raw = Number(fs.readFileSync(tempFile, 'utf8').trim());
          if (Number.isFinite(raw) && raw > 0) {
            const celsius = raw > 1000 ? raw / 1000 : raw;
            if (celsius > 10 && celsius < 120) {
              return { temperature_c: Number(celsius.toFixed(2)), temp_source: 'hwmon_sensor' };
            }
          }
        }
      }
    }
  } catch (_) {
    // fallback below
  }

  // 3. Modelo térmico derivado de carga de CPU (para VMs en AWS EC2 Nitro/Xen sin sensor ACPI expuesto)
  const targetTemp = 38.5 + cpuPercent * 0.42;
  lastEstimatedTemp = lastEstimatedTemp * 0.7 + targetTemp * 0.3;
  return {
    temperature_c: Number(lastEstimatedTemp.toFixed(2)),
    temp_source: 'estimated_ec2_thermal_model',
  };
}

function collectHostMetrics() {
  const cpu_percent = readCpuPercent();
  const mem = readMemoryStats();
  const bw = readBandwidthStats();
  const temp = readTemperatureCelsius(cpu_percent);

  latestSnapshot = {
    hostname: os.hostname(),
    platform: os.platform(),
    cpu_cores: os.cpus().length,
    cpu_percent,
    ram_percent: mem.ram_percent,
    ram_used_mb: mem.ram_used_mb,
    ram_total_mb: mem.ram_total_mb,
    bandwidth_rx_kbps: bw.bandwidth_rx_kbps,
    bandwidth_tx_kbps: bw.bandwidth_tx_kbps,
    bandwidth_total_kbps: bw.bandwidth_total_kbps,
    temperature_c: temp.temperature_c,
    temp_source: temp.temp_source,
    uptime_seconds: Math.floor(os.uptime()),
    timestamp_cdmx: getCdmxTimestamp(),
    timestamp_iso_cdmx: getCdmxIso(),
  };

  return latestSnapshot;
}

// Registrar Observable Gauges en OpenTelemetry para exportación OTLP de métricas de infraestructura
function registerOtelHostGauges() {
  const cpuGauge = meter.createObservableGauge('ec2_host_cpu_percent', {
    description: 'Porcentaje de uso de CPU del servidor EC2',
    unit: '%',
  });
  const ramGauge = meter.createObservableGauge('ec2_host_ram_percent', {
    description: 'Porcentaje de uso de memoria RAM del servidor EC2',
    unit: '%',
  });
  const bwGauge = meter.createObservableGauge('ec2_host_bandwidth_kbps', {
    description: 'Ancho de banda total de red del servidor EC2 (RX+TX)',
    unit: 'KB/s',
  });
  const tempGauge = meter.createObservableGauge('ec2_host_temperature_celsius', {
    description: 'Temperatura del servidor EC2 en grados Celsius',
    unit: 'Cel',
  });

  cpuGauge.addCallback((res) => {
    const snap = latestSnapshot || collectHostMetrics();
    res.observe(snap.cpu_percent, { host: snap.hostname });
  });
  ramGauge.addCallback((res) => {
    const snap = latestSnapshot || collectHostMetrics();
    res.observe(snap.ram_percent, { host: snap.hostname });
  });
  bwGauge.addCallback((res) => {
    const snap = latestSnapshot || collectHostMetrics();
    res.observe(snap.bandwidth_total_kbps, { host: snap.hostname });
  });
  tempGauge.addCallback((res) => {
    const snap = latestSnapshot || collectHostMetrics();
    res.observe(snap.temperature_c, { host: snap.hostname, source: snap.temp_source });
  });
}

function startHostMetricsCollector() {
  if (intervalHandle) return;
  collectHostMetrics(); // Muestra inicial para calibrar deltas

  if (!isTelemetryEnabled()) {
    return;
  }

  registerOtelHostGauges();

  const intervalMs = Number(process.env.HOST_METRICS_INTERVAL_MS || 10000);
  intervalHandle = setInterval(async () => {
    const snapshot = collectHostMetrics();
    await sendToOpenObserveStream('host_metrics', snapshot);
  }, intervalMs);

  // Enviar una muestra rápida a los 2 segundos del arranque
  setTimeout(async () => {
    const snapshot = collectHostMetrics();
    await sendToOpenObserveStream('host_metrics', snapshot);
  }, 2000);
}

function stopHostMetricsCollector() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

function getLatestHostMetrics() {
  return collectHostMetrics();
}

module.exports = {
  startHostMetricsCollector,
  stopHostMetricsCollector,
  getLatestHostMetrics,
  trackAppTraffic,
};
