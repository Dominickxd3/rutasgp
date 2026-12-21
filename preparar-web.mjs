// Uso: node preparar-web.mjs <carpeta del proyecto>. Pone en web/dist la API_KEY del servidor en lugar de la marca.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.argv[2]);
const { loadProductionEnvironment } = await import(pathToFileURL(resolve(root, 'scripts/production-env.mjs')).href);
loadProductionEnvironment();

const MARK = '__GP_API_KEY__';
const key = JSON.stringify(process.env.API_KEY).slice(1, -1);
const assets = resolve(root, 'web/dist/assets');
let files = 0;
for (const name of readdirSync(assets).filter((file) => file.endsWith('.js'))) {
  const file = resolve(assets, name);
  const source = readFileSync(file, 'utf8');
  if (!source.includes(MARK)) continue;
  writeFileSync(file, source.split(MARK).join(key));
  files += 1;
}
if (files === 0) throw new Error('La web compilada no contiene la marca de la clave.');
console.log(`Web preparada (${files} archivos).`);
