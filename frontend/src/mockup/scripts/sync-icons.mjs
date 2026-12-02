// Локальный скрипт макета: собирает в src/mockup/icons-extra.json все иконки solar:*,
// используемые в src/mockup/, не меняя прод-файл src/icons.json.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getIcons } from '@iconify/utils';

const __dirname = dirname(fileURLToPath(import.meta.url));
const mockupDir = resolve(__dirname, '..');
const frontendDir = resolve(mockupDir, '../..');

const solar = JSON.parse(
  readFileSync(join(frontendDir, 'node_modules/@iconify-json/solar/icons.json'), 'utf8')
);

const names = new Set();
for (const file of readdirSync(mockupDir, { recursive: true })) {
  if (!/\.jsx?$/.test(file)) continue;
  const content = readFileSync(join(mockupDir, file), 'utf8');
  for (const [, name] of content.matchAll(/solar:([a-z0-9-]+)/g)) {
    names.add(name);
  }
}

const outPath = join(mockupDir, 'icons-extra.json');
writeFileSync(outPath, JSON.stringify(getIcons(solar, [...names])));
console.log(`mockup icons-extra.json: ${names.size} иконок синхронизировано`);
