import { resolve } from 'node:path';

import { createPool } from './backend-pool';
import { CopySupervisor } from './copies';
import { createBalancer } from './proxy';

const MAX_COPIES = 8;

const log = (message: string): void => console.log(`[Balanceador] ${message}`);
const port = Number(process.env.PORT) || 3000;
const copies = Number(process.env.API_COPIES);
const firstPort = Number(process.env.API_COPIES_FIRST_PORT) || port + 100;

if (!Number.isInteger(copies) || copies < 2 || copies > MAX_COPIES) {
  console.error(`API_COPIES debe ser un número entre 2 y ${MAX_COPIES}.`);
  process.exit(1);
}

const pool = createPool(copies, firstPort);
const supervisor = new CopySupervisor(pool, resolve(__dirname, '../main.js'), log);
const server = createBalancer(pool, process.env.TRUST_PROXY?.trim().toLowerCase() === 'true');

let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  server.close();
  await supervisor.stop();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

server.once('error', (error) => {
  console.error(`[Balanceador] ${error.message}`);
  process.exit(1);
});
// Las copias se inician solo si el puerto quedó libre para este balanceador.
server.listen(port, process.env.HOST?.trim() || '0.0.0.0', () => {
  log(`${copies} copias de la API detrás del puerto ${port}`);
  supervisor.start();
});
