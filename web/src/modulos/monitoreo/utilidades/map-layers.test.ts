import assert from 'node:assert/strict';
import test from 'node:test';

import { availableLayers, countVisible, mapModuleFromPath, resolveLayers } from './map-layers';

test('cada pantalla tiene su módulo de capas', () => {
  assert.equal(mapModuleFromPath('/monitoreo/flota'), 'envivo');
  assert.equal(mapModuleFromPath('/monitoreo/recorridos/123'), 'recorridos');
  assert.equal(mapModuleFromPath('/monitoreo/historial'), 'historial');
  assert.equal(mapModuleFromPath('/monitoreo/geocercas'), 'geocercas');
  assert.equal(mapModuleFromPath('/distribucion/asignacion'), 'otros');
});

test('en Geocercas los camiones empiezan ocultos y no hay recorridos ni celulares', () => {
  const layers = resolveLayers('geocercas', null);
  assert.equal(layers.vehiculos, false);
  assert.equal(layers.sedes, true);
  assert.equal(layers.perimetros, true);
  const ids = availableLayers('geocercas').map((layer) => layer.id);
  assert.ok(!ids.includes('recorridos') && !ids.includes('celulares') && !ids.includes('paradas'));
  assert.ok(ids.includes('vehiculos'));
});

test('lo guardado manda, salvo capas que el módulo no tiene o valores raros', () => {
  const layers = resolveLayers('geocercas', { vehiculos: true, recorridos: true, sedes: 'no' });
  assert.equal(layers.vehiculos, true);
  assert.equal(layers.recorridos, false); // no existe en Geocercas
  assert.equal(layers.sedes, true); // valor no válido: el de por defecto
  assert.equal(resolveLayers('envivo', null).vehiculos, true);
  assert.equal(countVisible('geocercas', resolveLayers('geocercas', null)), 4);
});
