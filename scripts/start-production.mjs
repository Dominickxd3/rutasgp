import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadProductionEnvironment, projectRoot } from './production-env.mjs';

try {
  loadProductionEnvironment();
  // API_COPIES=2 o más inicia el balanceador; sin definir, una sola API como siempre.
  const balanced = Number(process.env.API_COPIES) > 1;
  const entry = resolve(projectRoot, balanced ? 'api/dist/balanceador/main.js' : 'api/dist/main.js');
  if (!existsSync(entry)) throw new Error('Falta la API compilada. Ejecute npm run build:production.');
  process.chdir(resolve(projectRoot, 'api'));
  await import(pathToFileURL(entry).href);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
