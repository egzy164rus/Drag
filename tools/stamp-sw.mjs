// Подставляет версию сборки (короткий SHA коммита) в sw.js и пишет version.json.
// Запускается в CI перед выкладкой; локально можно вызвать вручную: node tools/stamp-sw.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const arg = (process.argv[2] || 'dev').trim();
const ver = arg === 'dev' ? 'dev' : arg.slice(0, 7);
const file = new URL('../sw.js', import.meta.url);

const src = readFileSync(file, 'utf8');
if (!/const VERSION = '[^']*';/.test(src)) {
  console.error('stamp-sw: маркер VERSION не найден — проверь sw.js');
  process.exit(1);
}
writeFileSync(file, src.replace(/const VERSION = '[^']*';/, `const VERSION = 'dragproto-${ver}';`));

writeFileSync(new URL('../version.json', import.meta.url), JSON.stringify({
  version: `dragproto-${ver}`,
  commit: ver,
  builtAt: new Date().toISOString(),
}, null, 2) + '\n');

console.log(`stamp-sw: версия dragproto-${ver}`);
