import assert from 'node:assert/strict';
import test from 'node:test';

import { needsPrimary } from '../../../balanceador/routing';
import { leerPestana, temaDeRuta } from '../utilidades/tema-de-ruta';
import { CambiosService } from './cambios.service';
import { ConectadosService } from './conectados.service';

const cambio = (nombre: string) => ({ tema: 'geocercas' as const, accion: 'CREAR' as const, nombre, usuario: 'Ana', pestana: 'pestana-1' });

test('varias webs esperando reciben el cambio al momento', async () => {
  const servicio = new CambiosService();
  const { cursor } = await servicio.esperar(undefined, 5_000);
  const esperas = [1, 2, 3].map(() => servicio.esperar(cursor, 5_000));
  const inicio = Date.now();
  servicio.publicar(cambio('Bodega'));
  const lotes = await Promise.all(esperas);
  assert.ok(Date.now() - inicio < 500);
  assert.deepEqual(lotes.map((lote) => lote.cambios.map((item) => item.nombre)), [['Bodega'], ['Bodega'], ['Bodega']]);
});

test('lo que ocurre entre dos consultas no se pierde ni se repite', async () => {
  const servicio = new CambiosService();
  const inicio = await servicio.esperar(undefined, 10);
  servicio.publicar(cambio('A'));
  servicio.publicar(cambio('B'));
  const lote = await servicio.esperar(inicio.cursor, 10);
  assert.deepEqual(lote.cambios.map((item) => item.nombre), ['A', 'B']);
  assert.deepEqual((await servicio.esperar(lote.cursor, 10)).cambios, []);
});

test('si el servidor se reinició o pasó demasiado, pide volver a leer todo', async () => {
  const servicio = new CambiosService();
  const { cursor } = await servicio.esperar(undefined, 10);
  assert.equal((await servicio.esperar('otro.0', 10)).recargar, true);
  for (let i = 0; i < 301; i += 1) servicio.publicar(cambio(String(i)));
  assert.equal((await servicio.esperar(cursor, 10)).recargar, true);
});

test('al apagar la API no quedan consultas esperando', async () => {
  const servicio = new CambiosService();
  const { cursor } = await servicio.esperar(undefined, 10);
  const espera = servicio.esperar(cursor, 60_000);
  servicio.onModuleDestroy();
  assert.deepEqual((await espera).cambios, []);
});

test('cuenta personas, no pestañas, y quita a quien cerró la web', () => {
  const servicio = new ConectadosService();
  assert.equal(servicio.visto('a', 'ana', 'Ana', 1_000), true);
  assert.equal(servicio.visto('b', 'ana', 'Ana', 2_000), false);
  assert.equal(servicio.visto('c', 'luis', 'Luis', 40_000), true);
  assert.deepEqual(servicio.lista(40_000).map((item) => [item.nombre, item.pestanas]), [['Ana', 2], ['Luis', 1]]);
  assert.deepEqual(servicio.lista(60_000).map((item) => item.nombre), ['Luis']);
});

test('solo las escrituras de pantallas compartidas avisan, y la espera va a la copia principal', () => {
  assert.equal(temaDeRuta('PUT', '/api/map-styles/sede'), 'estilos');
  assert.equal(temaDeRuta('POST', '/api/acceso/login'), 'accesos');
  assert.equal(temaDeRuta('PUT', '/api/mobile/devices/abc/vehicle'), 'celulares');
  assert.equal(temaDeRuta('GET', '/api/mobile/devices/abc'), null);
  assert.equal(temaDeRuta('POST', '/api/mobile/positions/batch'), null);
  assert.equal(needsPrimary('GET', '/api/cambios?desde=x.1'), true);
  assert.equal(leerPestana('<script>'), null);
});

test('el celular despierta solo con los temas que le importan', async () => {
  const cambios = new CambiosService();
  const { cursor, actualizar } = await cambios.esperarTemas(['pedidos'], undefined, 1_000);
  assert.equal(actualizar, false);
  const espera = cambios.esperarTemas(['pedidos'], cursor, 5_000);
  let listo = false;
  void espera.then(() => { listo = true; });
  cambios.publicar({ tema: 'accesos', usuario: null, pestana: null });
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.equal(listo, false);
  cambios.publicar({ tema: 'pedidos', usuario: null, pestana: null });
  assert.equal((await espera).actualizar, true);
  // Sin novedades vence el plazo; al apagar la API no queda ninguna consulta abierta
  const { cursor: fin } = await cambios.esperarTemas(['pedidos'], undefined, 0);
  assert.equal((await cambios.esperarTemas(['pedidos'], fin, 30)).actualizar, false);
  const abierta = cambios.esperarTemas(['pedidos'], fin, 60_000);
  cambios.onModuleDestroy();
  assert.equal((await abierta).actualizar, false);
});
