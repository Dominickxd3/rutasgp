import test from 'node:test';
import assert from 'node:assert/strict';

import { locateUnits, placeDetail, placeLabel } from './unit-location.utils';

const circle = (latitude: number, longitude: number) => ({ shape: 'circle' as const, latitude, longitude, radius: 100 });

test('ubica cada vehículo en sede, cliente o fuera de sede', () => {
  const places = locateUnits(
    [
      { idUnidad: 'a', latitud: -12, longitud: -77 },
      { idUnidad: 'b', latitud: -12.1, longitud: -77.1 },
      { idUnidad: 'c', latitud: -13, longitud: -78 },
    ],
    [
      { name: 'Cliente X', geometry: circle(-12, -77), purpose: 'cliente' },
      { name: 'Canto bello 177', geometry: circle(-12, -77), sedeNombre: 'Grupo Pecuario S.A.C.' },
      { name: 'Bodega Y', geometry: circle(-12.1, -77.1), purpose: 'cliente' },
    ],
  );
  // La sede manda sobre un cliente que se superpone
  assert.deepEqual(places.get('a'), { kind: 'sede', name: 'Canto bello 177' });
  assert.equal(placeLabel(places.get('b')), 'En cliente');
  assert.equal(placeDetail(places.get('b')), 'En cliente · Bodega Y');
  assert.equal(placeLabel(places.get('c')), 'Fuera de sede');
  assert.equal(placeDetail(places.get('a')), 'Canto bello 177');
});
