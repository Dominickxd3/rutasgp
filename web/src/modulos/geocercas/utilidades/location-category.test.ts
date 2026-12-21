import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_MAP_STYLES } from '../configuracion/map-styles.config';
import { effectiveClassification, locationCategory, resolveColor } from './location-category';

test('un cliente vinculado al ERP usa la clasificación del ERP, no la manual', () => {
  const linked = { purpose: 'cliente' as const, clienteId: 25, erpClassification: 'principal' as const, classification: 'tercero' as const };
  assert.equal(effectiveClassification(linked), 'principal');
  assert.equal(locationCategory(linked), 'principal');
});

test('un cliente sin ERP usa la manual; sin ninguna queda sin clasificar', () => {
  assert.equal(locationCategory({ purpose: 'cliente', clienteId: null, classification: 'directo' }), 'directo');
  assert.equal(locationCategory({ purpose: 'cliente', clienteId: null }), 'sin_clasificar');
  assert.equal(locationCategory({ purpose: 'cliente', clienteId: 9, erpClassification: null }), 'sin_clasificar');
});

test('sedes y zonas tienen su propia categoría', () => {
  assert.equal(locationCategory({ sedeNombre: 'Grupo Pecuario S.A.C.' }), 'sede');
  assert.equal(locationCategory({ purpose: 'zona' }), 'zona');
});

test('el color propio manda; sin él, el de la categoría (editable en Estilos del mapa)', () => {
  const styles = { ...DEFAULT_MAP_STYLES, tercero: '#111111' };
  const client = { purpose: 'cliente' as const, clienteId: null, classification: 'tercero' as const };
  assert.equal(resolveColor(client, styles), '#111111');
  assert.equal(resolveColor({ ...client, color: '#abcdef' }, styles), '#abcdef');
  assert.equal(resolveColor({ ...client, color: 'rojo' }, styles), '#111111');
  // El violeta fijo de antes cuenta como automático
  assert.equal(resolveColor({ ...client, color: '#8b5cf6' }, styles), '#111111');
});
