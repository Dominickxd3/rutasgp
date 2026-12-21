import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';

import { BackendPool, type Backend } from './backend-pool';
import { createBalancer } from './proxy';
import { needsPrimary } from './routing';

const listen = (server: Server) => new Promise<number>((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
});

async function setup(t: TestContext, trustProxy = false) {
  const seen: Array<{ name: string; request: IncomingMessage; body: string }> = [];
  const servers: Server[] = [];
  const backends: Backend[] = [];
  for (const name of ['principal', 'copia 2', 'copia 3']) {
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => { body += chunk; });
      request.on('end', () => {
        seen.push({ name, request, body });
        setTimeout(() => response.end(name), 20);
      });
    });
    servers.push(server);
    backends.push({ name, port: await listen(server), primary: name === 'principal', healthy: true, active: 0 });
  }
  const balancer = createBalancer(new BackendPool(backends), trustProxy);
  const url = `http://127.0.0.1:${await listen(balancer)}`;
  t.after(() => [balancer, ...servers].forEach((server) => { server.closeAllConnections(); server.close(); }));
  return { url, seen, servers, backends };
}

test('solo las consultas sin datos en memoria se reparten', () => {
  assert.equal(needsPrimary('GET', '/api/trips?date=2026-12-19'), false);
  assert.equal(needsPrimary('GET', '/distribucion/asignacion'), false);
  assert.equal(needsPrimary('POST', '/api/trips/consolidate'), true);
  assert.equal(needsPrimary('GET', '/api/mobile/live?roads=0'), true);
  assert.equal(needsPrimary('GET', '/api/%6dobile/live'), true);
  assert.equal(needsPrimary('GET', '/api/fleet/units'), true);
});

test('reparte las consultas entre todas las copias y las escrituras van a la principal', async (t) => {
  const { url, seen, backends } = await setup(t);
  const names = await Promise.all(Array.from({ length: 9 }, async () => (await fetch(`${url}/api/trips`)).text()));
  for (const { name } of backends) assert.equal(names.filter((item) => item === name).length, 3, name);

  const saved = await fetch(`${url}/api/mobile/positions/batch`, { method: 'POST', body: 'lecturas' });
  assert.equal(await saved.text(), 'principal');
  assert.equal(seen.at(-1)?.body, 'lecturas');
  assert.ok(backends.every((item) => item.active === 0));
});

test('si una copia se cae, otra responde la consulta', async (t) => {
  const { url, servers, backends } = await setup(t);
  servers[1].closeAllConnections();
  await new Promise((resolve) => servers[1].close(resolve));
  const names = await Promise.all(Array.from({ length: 6 }, async () => (await fetch(`${url}/api/trips`)).text()));
  assert.ok(names.every((name) => name === 'principal' || name === 'copia 3'));
  assert.equal(backends[1].healthy, false);
});

test('sin la principal no se guarda en otra copia: se avisa con 503', async (t) => {
  const { url, seen, backends } = await setup(t);
  backends[0].healthy = false;
  assert.equal((await fetch(`${url}/api/mobile/events/batch`, { method: 'POST', body: 'x' })).status, 503);
  assert.equal(seen.length, 0);
  assert.equal((await fetch(`${url}/api/trips`)).status, 200);
});

test('la IP del cliente solo se acepta si viene de un proxy de confianza', async (t) => {
  const headers = { 'x-forwarded-for': '203.0.113.7' };
  const direct = await setup(t);
  await fetch(`${direct.url}/api/trips`, { headers });
  assert.equal(direct.seen[0].request.headers['x-forwarded-for'], '127.0.0.1');
  const behindIis = await setup(t, true);
  await fetch(`${behindIis.url}/api/trips`, { headers });
  assert.equal(behindIis.seen[0].request.headers['x-forwarded-for'], '203.0.113.7');
});
