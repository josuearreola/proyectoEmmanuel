/**
 * Utilidad de formato de fecha y hora en zona horaria CDMX (America/Mexico_City).
 */

const CDMX_TIMEZONE = 'America/Mexico_City';

function getCdmxParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CDMX_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return { ...parts, hour, ms };
}

/**
 * Devuelve marca de tiempo legible en horario CDMX:
 * Ejemplo: "2026-11-30 14:25:03.120 CST (CDMX)"
 */
function getCdmxTimestamp(date = new Date()) {
  const p = getCdmxParts(date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}.${p.ms} CST (CDMX)`;
}

/**
 * Devuelve marca de tiempo ISO-8601 con offset fijo de CDMX (-06:00).
 * Nota: México abolió el horario de verano en CDMX (UTC-6 todo el año).
 */
function getCdmxIso(date = new Date()) {
  const p = getCdmxParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.${p.ms}-06:00`;
}

module.exports = {
  CDMX_TIMEZONE,
  getCdmxTimestamp,
  getCdmxIso,
};
