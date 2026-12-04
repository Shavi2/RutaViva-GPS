// Entrada única: node tests/run.cjs   (equivale a: node --test --test-concurrency=1 "tests/*.test.cjs")
const { spawnSync } = require('child_process'), path = require('path');
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', path.join(__dirname, '*.test.cjs'), ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
process.exit(r.status ?? 1);
