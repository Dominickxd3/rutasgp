import {
  averagePoint, clampGeofenceRadius, destinationPoint, distanceMeters, polygonAreaMeters, type LatLng,
} from '../../../utilidades/geo';
import type { Geofence } from '../tipos/geofence.types';

/** Cómo se edita la forma: caja (siempre rectángulo), círculo o cada esquina por separado. */
export type ShapeMode = 'box' | 'circle' | 'free';

interface Point { x: number; y: number }
const M_PER_LAT = 111_132.954;
/** Una caja dibujada a mano no tiene 90° exactos: con esta diferencia sigue siendo una caja. */
const ANGLE_TOLERANCE_DEG = 15;
const MIN_SIDE_M = 5;
const CIRCLE_VERTICES = 24;

function projection(origin: LatLng) {
  const perLng = 111_412.84 * Math.cos((origin.latitude * Math.PI) / 180);
  return {
    toXY: (p: LatLng): Point => ({ x: (p.longitude - origin.longitude) * perLng, y: (p.latitude - origin.latitude) * M_PER_LAT }),
    toLatLng: ({ x, y }: Point): LatLng => ({ latitude: origin.latitude + y / M_PER_LAT, longitude: origin.longitude + x / perLng }),
  };
}
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const unit = (a: Point): Point => { const length = Math.hypot(a.x, a.y) || 1; return { x: a.x / length, y: a.y / length }; };
const along = (from: Point, u: Point, a: number, v: Point, b: number): Point =>
  ({ x: from.x + u.x * a + v.x * b, y: from.y + u.y * a + v.y * b });
const samePoint = (a: LatLng, b: LatLng) =>
  Math.abs(a.latitude - b.latitude) < 1e-9 && Math.abs(a.longitude - b.longitude) < 1e-9;

export function isRectangle(vertices: LatLng[]): boolean {
  if (vertices.length !== 4) return false;
  const points = vertices.map(projection(vertices[0]).toXY);
  const limit = Math.sin((ANGLE_TOLERANCE_DEG * Math.PI) / 180);
  return points.every((point, i) => {
    const before = minus(points[(i + 3) % 4], point);
    const after = minus(points[(i + 1) % 4], point);
    return Math.hypot(before.x, before.y) > 0.5 && Math.hypot(after.x, after.y) > 0.5
      && Math.abs(dot(unit(before), unit(after))) <= limit;
  });
}

/** `freeCorners`: la persona eligió mover cada esquina por separado aunque hoy sea una caja. */
export function shapeMode(geometry: Geofence, freeCorners = false): ShapeMode {
  if (geometry.shape === 'circle') return 'circle';
  return !freeCorners && isRectangle(geometry.vertices) ? 'box' : 'free';
}

/**
 * Corrige un arrastre para que la caja no se deforme. Al mover una esquina, la opuesta queda fija;
 * al mover el punto medio de un lado (llega como vértice agregado), se corre solo ese lado.
 */
export function keepRectangle(previous: LatLng[], next: LatLng[]): LatLng[] {
  const { toXY, toLatLng } = projection(previous[0]);
  const old = previous.map(toXY);

  if (next.length === 5) {
    const added = next.findIndex((point, i) => !previous[i] || !samePoint(point, previous[i]));
    const a = (added + 3) % 4;
    const b = added % 4;
    const inner = minus(old[(a + 3) % 4], old[a]);
    const side = unit(minus(old[b], old[a]));
    const normal = unit(along(inner, side, -dot(inner, side), side, 0));
    const shift = dot(minus(toXY(next[added]), old[a]), normal);
    if (dot(inner, normal) - shift < MIN_SIDE_M) return previous;
    return previous.map((point, i) => (i === a || i === b ? toLatLng(along(old[i], normal, shift, side, 0)) : point));
  }

  const moved = next.length === 4 ? next.flatMap((point, i) => (samePoint(point, previous[i]) ? [] : [i])) : [];
  if (moved.length !== 1) return next;
  const corner = moved[0];
  const fixed = (corner + 2) % 4;
  const u = unit(minus(old[(fixed + 1) % 4], old[fixed]));
  let v: Point = { x: -u.y, y: u.x };
  if (dot(minus(old[(fixed + 3) % 4], old[fixed]), v) < 0) v = { x: -v.x, y: -v.y };
  const diagonal = minus(toXY(next[corner]), old[fixed]);
  const a = dot(diagonal, u);
  const b = dot(diagonal, v);
  if (a < MIN_SIDE_M || b < MIN_SIDE_M) return previous;
  const result = [...previous];
  result[(fixed + 1) % 4] = toLatLng(along(old[fixed], u, a, v, 0));
  result[corner] = next[corner];
  result[(fixed + 3) % 4] = toLatLng(along(old[fixed], u, 0, v, b));
  return result;
}

/** Rectángulo que envuelve la figura, con la inclinación de su lado más largo. */
function boundingBox(vertices: LatLng[]): LatLng[] {
  const { toXY, toLatLng } = projection(vertices[0]);
  const points = vertices.map(toXY);
  const sides = points.map((point, i) => minus(points[(i + 1) % points.length], point));
  const u = unit(sides.reduce((longest, side) => (dot(side, side) > dot(longest, longest) ? side : longest)));
  const v = { x: -u.y, y: u.x };
  const as = points.map((point) => dot(point, u));
  const bs = points.map((point) => dot(point, v));
  const [a0, a1, b0, b1] = [Math.min(...as), Math.max(...as), Math.min(...bs), Math.max(...bs)];
  return [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => toLatLng(along({ x: 0, y: 0 }, u, a, v, b)));
}

const ring = (center: LatLng, radius: number, bearings: number[]) =>
  bearings.map((bearing) => destinationPoint(center, radius, bearing));

/** Cambia el tipo de forma en el mismo lugar y con un tamaño parecido. */
export function convertShape(geometry: Geofence, mode: ShapeMode): Geofence {
  if (geometry.shape === 'circle') {
    if (mode === 'circle') return geometry;
    // Misma superficie que el círculo
    return mode === 'box'
      ? { shape: 'polygon', vertices: ring(geometry, geometry.radius * Math.sqrt(Math.PI / 2), [315, 45, 135, 225]) }
      : { shape: 'polygon', vertices: ring(geometry, geometry.radius, [0, 45, 90, 135, 180, 225, 270, 315]) };
  }
  const { vertices } = geometry;
  if (mode === 'free') return geometry;
  if (mode === 'box') return { shape: 'polygon', vertices: boundingBox(vertices) };
  const center = averagePoint(boundingBox(vertices)) ?? vertices[0];
  return { shape: 'circle', ...center, radius: clampGeofenceRadius(Math.round(Math.sqrt(polygonAreaMeters(vertices) / Math.PI))) };
}

/** El servidor guarda los círculos de sede como polígono de 48 lados: aquí se vuelven a ver como círculo. */
export function restoreCircle(vertices: LatLng[]): Geofence {
  const polygon: Geofence = { shape: 'polygon', vertices };
  const center = vertices.length >= CIRCLE_VERTICES ? averagePoint(vertices) : null;
  if (!center) return polygon;
  const distances = vertices.map((point) => distanceMeters(center, point));
  const radius = distances.reduce((sum, value) => sum + value, 0) / distances.length;
  return distances.every((value) => Math.abs(value - radius) <= radius * 0.015) ? { shape: 'circle', ...center, radius } : polygon;
}
