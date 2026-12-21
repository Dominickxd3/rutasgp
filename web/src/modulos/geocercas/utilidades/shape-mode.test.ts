import assert from 'node:assert/strict';
import test from 'node:test';

import { destinationPoint, distanceMeters, polygonAreaMeters, type LatLng } from '../../../utilidades/geo';
import { convertShape, isRectangle, keepRectangle, restoreCircle, shapeMode } from './shape-mode';

const CENTER = { latitude: -11.981, longitude: -77.0055 };
// Caja inclinada de 60 × 40 m, como las sedes reales
const from = (point: LatLng, meters: number, bearing: number) => destinationPoint(point, meters, bearing);
const A = CENTER;
const B = from(A, 60, 35);
const C = from(B, 40, 125);
const D = from(A, 40, 125);
const BOX = [A, B, C, D];
const sides = (v: LatLng[]) => v.map((point, i) => Math.round(distanceMeters(point, v[(i + 1) % v.length])));
const square = (v: LatLng[]) => {
  assert.equal(v.length, 4);
  const [a, b, c, d] = sides(v);
  assert.ok(Math.abs(a - c) <= 1 && Math.abs(b - d) <= 1, `lados ${a} ${b} ${c} ${d}`);
  assert.ok(Math.abs(distanceMeters(v[0], v[2]) - distanceMeters(v[1], v[3])) < 1, 'diagonales iguales');
};

test('mover cualquier esquina mantiene el rectángulo y deja fija la opuesta', () => {
  BOX.forEach((corner, i) => {
    const target = from(corner, 15, 80 + i * 90);
    const result = keepRectangle(BOX, BOX.map((point, j) => (j === i ? target : point)));
    square(result);
    assert.deepEqual(result[i], target);
    assert.deepEqual(result[(i + 2) % 4], BOX[(i + 2) % 4]);
  });
});

test('mover el punto medio de un lado corre solo ese lado, sin agregar esquinas', () => {
  BOX.forEach((_, i) => {
    const middle = from(from(BOX[i], sides(BOX)[i] / 2, [35, 125, 215, 305][i]), 10, [305, 35, 125, 215][i]);
    const result = keepRectangle(BOX, [...BOX.slice(0, i + 1), middle, ...BOX.slice(i + 1)]);
    square(result);
    assert.equal(sides(result)[(i + 1) % 4], sides(BOX)[(i + 1) % 4] + 10);
  });
});

test('la caja no se aplasta ni se voltea, y moverla entera no la cambia', () => {
  assert.deepEqual(keepRectangle(BOX, [from(C, 5, 125), B, C, D]), BOX);
  const shifted = BOX.map((point) => from(point, 30, 10));
  assert.deepEqual(keepRectangle(BOX, shifted), shifted);
});

test('reconoce el tipo de forma', () => {
  assert.equal(shapeMode({ shape: 'polygon', vertices: BOX }), 'box');
  assert.equal(shapeMode({ shape: 'polygon', vertices: BOX }, true), 'free');
  assert.equal(isRectangle([A, B, from(C, 40, 125), D]), false);
  assert.equal(shapeMode({ shape: 'circle', ...CENTER, radius: 60 }), 'circle');
});

test('cambiar de forma conserva el lugar y el tamaño', () => {
  const circle = { shape: 'circle' as const, ...CENTER, radius: 100 };
  const box = convertShape(circle, 'box');
  assert.ok(box.shape === 'polygon');
  square(box.vertices);
  assert.ok(Math.abs(polygonAreaMeters(box.vertices) / (Math.PI * 100 ** 2) - 1) < 0.02);
  const back = convertShape(box, 'circle');
  assert.ok(back.shape === 'circle' && Math.abs(back.radius - 100) <= 1 && distanceMeters(back, CENTER) < 1);
});

test('un círculo guardado como polígono de 48 lados vuelve a ser círculo', () => {
  const saved = Array.from({ length: 48 }, (_, i) => destinationPoint(CENTER, 80, i * 7.5));
  const circle = restoreCircle(saved);
  assert.ok(circle.shape === 'circle' && Math.abs(circle.radius - 80) < 0.5);
  assert.equal(restoreCircle(BOX).shape, 'polygon');
});
