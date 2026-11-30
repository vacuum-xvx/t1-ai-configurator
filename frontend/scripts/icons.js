// Собирает в src/icons.json только те иконки Solar, что есть в коде (solar:имя).
// Так иконки входят в сборку, и браузер не ходит за ними в интернет (api.iconify.design).
// Запускается сам перед npm run dev и npm run build.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { getIcons } from '@iconify/utils';

const solar = JSON.parse(readFileSync('node_modules/@iconify-json/solar/icons.json', 'utf8'));
const names = new Set();
for (const file of readdirSync('src', { recursive: true })) {
  if (!/\.[jt]sx?$/.test(file)) continue;
  for (const [, name] of readFileSync(`src/${file}`, 'utf8').matchAll(/solar:([a-z0-9-]+)/g)) {
    names.add(name);
  }
}
writeFileSync('src/icons.json', JSON.stringify(getIcons(solar, [...names])));
console.log(`icons.json: ${names.size} иконок`);
