import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';

import { currentUsage } from '../utilidades/map-usage';
import { GoogleTilesService } from './google-tiles.service';
import { MapProviderService } from './map-provider.service';
import { MapUsageService } from './map-usage.service';

function setup(t: TestContext, options: { apiKey?: string; dailyLimit?: number; status?: number; expiresInMs?: number } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'rutas-mapas-'));
  const values: Record<string, unknown> = {
    'googleMaps.apiKey': options.apiKey ?? 'clave-secreta',
    'googleMaps.dailyLimit': options.dailyLimit ?? 100,
    'googleMaps.monthlyLimit': 1_000,
    'googleMaps.usageFile': join(folder, 'consumo.json'),
  };
  const config = { get: (key: string, fallback?: unknown) => values[key] ?? fallback } as any;
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { pathname } = new URL(url);
    calls.push(pathname);
    if (options.status) return new Response('', { status: options.status });
    if (pathname.endsWith('createSession')) {
      return Response.json({ session: 's', expiry: String(Math.floor((Date.now() + (options.expiresInMs ?? 14 * 86_400_000)) / 1_000)) });
    }
    return new Response('imagen', { headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=60' } });
  });
  const usage = new MapUsageService(config);
  const google = new GoogleTilesService(config, usage);
  t.after(() => { usage.onModuleDestroy(); rmSync(folder, { recursive: true, force: true }); });
  return { calls, config, usage, google, providers: new MapProviderService(google, usage) };
}

const sessions = (calls: string[]) => calls.filter((path) => path.endsWith('createSession')).length;

test('varias imágenes a la vez comparten una sola sesión de Google', async (t) => {
  const { calls, google } = setup(t);
  const tiles = await Promise.all([0, 1, 2, 3].map((x) => google.tile('roadmap', 4, x, 5)));
  assert.equal(sessions(calls), 1);
  assert.equal(tiles[0].cacheControl, 'private, max-age=60');
});

test('la sesión se renueva antes de vencer', async (t) => {
  const { calls, google } = setup(t, { expiresInMs: 60_000 });
  await google.tile('roadmap', 4, 1, 1);
  await google.tile('roadmap', 4, 1, 2);
  assert.equal(sessions(calls), 2);
});

test('al llegar al límite no se pide nada más a Google y deja de ofrecerse', async (t) => {
  const { calls, google, providers } = setup(t, { dailyLimit: 1 });
  await google.tile('roadmap', 4, 1, 1);
  await assert.rejects(google.tile('roadmap', 4, 1, 2), { status: 429 });
  assert.equal(calls.length, 2);
  assert.deepEqual(providers.list().map((item) => item.available), [true, false, false]);
});

test('si Google rechaza la clave, se deja de insistir y queda OpenStreetMap', async (t) => {
  const { calls, google, providers } = setup(t, { status: 403 });
  await assert.rejects(google.tile('satellite', 4, 1, 1), { status: 503 });
  await assert.rejects(google.tile('satellite', 4, 1, 2), { status: 503 });
  assert.equal(calls.length, 1);
  assert.deepEqual(providers.list().map((item) => item.available), [true, false, false]);
});

test('sin clave no se llama a Google', async (t) => {
  const { calls, google, providers } = setup(t, { apiKey: '' });
  await assert.rejects(google.tile('roadmap', 4, 1, 1), { status: 503 });
  assert.equal(calls.length, 0);
  assert.equal(providers.list()[0].available, true);
});

test('el consumo se conserva al reiniciar y vuelve a cero al cambiar el mes', async (t) => {
  const { config, google, usage } = setup(t);
  await google.tile('roadmap', 4, 1, 1);
  usage.onModuleDestroy();
  assert.equal(new MapUsageService(config).current.monthTiles, 1);
  const saved = { day: '2026-12-31', dayTiles: 5, month: '2026-12', monthTiles: 90 };
  assert.deepEqual(currentUsage(saved, new Date('2027-01-01T20:00:00Z')), { day: '2027-01-01', dayTiles: 0, month: '2027-01', monthTiles: 0 });
});
