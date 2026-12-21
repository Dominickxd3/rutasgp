import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_MAP_STYLES, erpClassification, fromDbCategory, mergeStyles, normalizeHex, toDbCategory } from './map-styles';

test('la clasificación sale del código de tipo de cliente del ERP', () => {
  assert.equal(erpClassification('210001'), 'directo');
  assert.equal(erpClassification('210002'), 'tercero');
  assert.equal(erpClassification('210003 '), 'principal');
  assert.equal(erpClassification('210009'), null);
  assert.equal(erpClassification(null), null);
});

test('los guardados reemplazan a los predeterminados y lo inválido se ignora', () => {
  const styles = mergeStyles([
    { categoria: 'PRINCIPAL', color: '#123abc' },
    { categoria: 'OTRA', color: '#000000' },
    { categoria: 'SEDE', color: 'azul' },
  ]);
  assert.equal(styles.principal, '#123ABC');
  assert.equal(styles.sede, DEFAULT_MAP_STYLES.sede);
  assert.equal(styles.directo, DEFAULT_MAP_STYLES.directo);
});

test('valida colores HEX y categorías', () => {
  assert.equal(normalizeHex(' #9333ea '), '#9333EA');
  assert.equal(normalizeHex('#93e'), null);
  assert.equal(fromDbCategory('SIN_CLASIFICAR'), 'sin_clasificar');
  assert.equal(toDbCategory('tercero'), 'TERCERO');
});
