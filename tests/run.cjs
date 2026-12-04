// Entrada única: node tests/run.cjs   (equivale a: node --test --test-concurrency=1 "tests/*.test.cjs")
// Con RV_P1=1 (o RV_P1=P1-01,P1-05…) se añade además tests/08-fase1.p1.cjs (e2e nuevos de la Fase 1; ver ese fichero y tests/README.md).
const { spawnSync } = require('child_process'), path = require('path');
const files = [path.join(__dirname, '*.test.cjs')];
if ((process.env.RV_P1 || '').trim()) files.push(path.join(__dirname, '08-fase1.p1.cjs'));
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', ...files, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
process.exit(r.status ?? 1);
