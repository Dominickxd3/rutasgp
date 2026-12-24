import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Controller, Get, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { createHttpAdapter, enableCompression } from '../comun/http/http-adapter';
import { firmarEnlace } from './enlace-apk';
import { configureWebHost } from './web-host';

class SampleController {
  read() { return { texto: 'a'.repeat(5_000) }; }
  save() { return { ok: true }; }
}
Controller('datos')(SampleController);
Get()(SampleController.prototype, 'read', Object.getOwnPropertyDescriptor(SampleController.prototype, 'read')!);
Post()(SampleController.prototype, 'save', Object.getOwnPropertyDescriptor(SampleController.prototype, 'save')!);
class SampleModule {}
Module({ controllers: [SampleController] })(SampleModule);

test('Fastify sirve la web, las actualizaciones y la API sin mezclarlas', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'rutas-web-'));
  const web = join(root, 'web');
  const updates = join(root, 'apk');
  mkdirSync(join(web, 'assets'), { recursive: true });
  mkdirSync(updates);
  writeFileSync(join(web, 'index.html'), '<html>inicio</html>');
  writeFileSync(join(web, 'assets', 'app.js'), 'codigo');
  writeFileSync(join(web, '.env'), 'oculto');
  writeFileSync(join(updates, 'latest.json'), '{"v":1}');
  writeFileSync(join(updates, 'RUTAS-GP-12.apk'), 'apk');
  writeFileSync(join(updates, 'privado.txt'), 'no');
  const previous = process.env.RUTAS_GP_UPDATES_DIR;
  process.env.RUTAS_GP_UPDATES_DIR = updates;
  const previousSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = 'secreto';

  const app = await NestFactory.create<NestFastifyApplication>(SampleModule, createHttpAdapter(false), { logger: false });
  t.after(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = previousSecret;
    if (previous === undefined) delete process.env.RUTAS_GP_UPDATES_DIR;
    else process.env.RUTAS_GP_UPDATES_DIR = previous;
    rmSync(root, { recursive: true, force: true });
  });
  app.setGlobalPrefix('api');
  await enableCompression(app);
  await configureWebHost(app, web);
  await app.init();
  const get = (url: string, headers = {}) => app.inject({ method: 'GET', url, headers });

  for (const page of ['/', '/distribucion/asignacion', '/flota?unidad=1']) {
    const response = await get(page);
    assert.equal(response.body, '<html>inicio</html>', page);
    assert.equal(response.headers['cache-control'], 'no-cache');
  }
  assert.equal((await get('/assets/app.js')).headers['cache-control'], 'public, max-age=31536000, immutable');
  assert.equal((await get('/assets/falta.js')).statusCode, 404);
  assert.notEqual((await get('/.env')).body, 'oculto');
  assert.notEqual((await get('/..%2fapk%2fprivado.txt')).body, 'no');

  assert.equal((await get('/rutas-gp-updates/latest.json')).body, '{"v":1}');
  const apk = await get('/rutas-gp-updates/RUTAS-GP-12.apk', { 'accept-encoding': 'gzip' });
  assert.equal(apk.headers['content-type'], 'application/vnd.android.package-archive');
  assert.match(String(apk.headers['content-disposition']), /RUTAS-GP-12\.apk/);
  assert.equal(apk.headers['content-encoding'], undefined);
  for (const path of ['', '/', '/privado.txt', '/..%2fweb%2findex.html']) {
    assert.equal((await get(`/rutas-gp-updates${path}`)).statusCode, 404, path);
  }

  const link = '/descargar-app/' + firmarEnlace({ version: 12, vence: Date.now() + 60_000 }, 'secreto');
  assert.match((await get(link)).body, new RegExp(`${link}/RUTAS-GP-12\\.apk`));
  const shared = await get(`${link}/RUTAS-GP-12.apk`);
  assert.equal(shared.body, 'apk');
  assert.equal(shared.headers['cache-control'], 'no-store');
  const old = '/descargar-app/' + firmarEnlace({ version: 12, vence: Date.now() - 1 }, 'secreto');
  for (const path of [old, `${old}/RUTAS-GP-12.apk`, `${link}/privado.txt`, `${link}/x/RUTAS-GP-12.apk`, `${link}0`, '/descargar-app', '/descargar-app/']) {
    assert.equal((await get(path)).statusCode, 410, path);
  }

  const data = await get('/api/datos/', { 'accept-encoding': 'gzip' });
  assert.equal(data.headers['content-encoding'], 'gzip');
  assert.equal((await get('/api/no-existe')).statusCode, 404);
  const empty = await app.inject({ method: 'POST', url: '/api/datos', headers: { 'content-type': 'application/json' } });
  assert.equal(empty.statusCode, 201);
});
