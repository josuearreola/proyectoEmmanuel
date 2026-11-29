/**
 * Orquestador local de pruebas completas:
 * 1. Ejecuta Jest (Backend)
 * 2. Ejecuta Playwright (Frontend E2E)
 * 3. Genera el Reporte Formal PDF con Playwright
 */

const { spawnSync } = require('child_process');

function run(cmd, args) {
  console.log(`\n▶ Ejecutando: ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, { stdio: 'inherit', shell: true });
  return res.status === 0;
}

const jestOk = run('npm', ['run', 'test:backend']);
const pwOk = run('npm', ['run', 'test:e2e']);
const pdfOk = run('npm', ['run', 'report:pdf']);

if (!jestOk || !pwOk || !pdfOk) {
  console.error('\n❌ Una o más etapas fallaron.');
  process.exit(1);
}

console.log('\n✅ Todas las pruebas y el reporte formal PDF se generaron exitosamente.');
