import { destinationPoint, distanceMeters, polygonContains, type LatLng } from '../../../utilidades/geo';
import type { Geofence } from '../tipos/geofence.types';

/** Vértices de la geocerca; un círculo se aproxima con 48 lados (error < 0,3 %). */
export function outline(geometry: Geofence): LatLng[] {
  if (geometry.shape === 'polygon') return geometry.vertices;
  return Array.from({ length: 48 }, (_, index) => destinationPoint(geometry, geometry.radius, (index * 360) / 48));
}

export function geofenceContains(geometry: Geofence, point: LatLng): boolean {
  return geometry.shape === 'circle'
    ? distanceMeters(geometry, point) <= geometry.radius
    : polygonContains(point, geometry.vertices);
}

function segmentsCross(a: LatLng, b: LatLng, c: LatLng, d: LatLng): boolean {
  const orient = (p: LatLng, q: LatLng, r: LatLng) =>
    Math.sign((q.longitude - p.longitude) * (r.latitude - p.latitude) - (q.latitude - p.latitude) * (r.longitude - p.longitude));
  return orient(a, b, c) !== orient(a, b, d) && orient(c, d, a) !== orient(c, d, b);
}

/** Dos geocercas se superponen si un borde cruza al otro o una está dentro de la otra. */
export function geofencesOverlap(a: Geofence, b: Geofence): boolean {
  if (a.shape === 'circle' && b.shape === 'circle') return distanceMeters(a, b) < a.radius + b.radius;
  const pa = outline(a);
  const pb = outline(b);
  if (pa.some((point) => geofenceContains(b, point)) || pb.some((point) => geofenceContains(a, point))) return true;
  for (let i = 0; i < pa.length; i += 1) {
    for (let j = 0; j < pb.length; j += 1) {
      if (segmentsCross(pa[i], pa[(i + 1) % pa.length], pb[j], pb[(j + 1) % pb.length])) return true;
    }
  }
  return false;
}

/** Ubicaciones activas que se superponen con `target` (sin contarse a sí misma). */
export function findOverlaps<T extends { id: string; geometry: Geofence; active: boolean }>(target: T, others: T[]): T[] {
  return others.filter((other) => other.id !== target.id && other.active && geofencesOverlap(target.geometry, other.geometry));
}

/** Centro del círculo, o promedio de los vértices. */
function centerOf(geometry: Geofence): LatLng {
  if (geometry.shape === 'circle') return geometry;
  const total = geometry.vertices.length;
  return {
    latitude: geometry.vertices.reduce((sum, point) => sum + point.latitude, 0) / total,
    longitude: geometry.vertices.reduce((sum, point) => sum + point.longitude, 0) / total,
  };
}

interface Registered { id: string; active: boolean; clienteId: number | null; otros?: Array<{ id: number }>; geometry: Geofence }

/**
 * Geocercas ya creadas, activas o anuladas, del mismo cliente o en el mismo lugar que la que se
 * registra. Mismo lugar = el centro de una cae dentro de la otra: dos vecinas que solo se rozan no cuentan.
 */
export function findRegistered<T extends Registered>(
  target: { id: string | null; clienteIds: number[]; geometry: Geofence | null; point: LatLng | null },
  others: T[],
): Array<{ location: T; sameClient: boolean; samePlace: boolean }> {
  const { geometry } = target;
  const center = geometry ? centerOf(geometry) : target.point;
  return others.flatMap((location) => {
    if (location.id === target.id) return [];
    const sameClient = [location.clienteId, ...(location.otros ?? []).map(({ id }) => id)]
      .some((id) => id !== null && target.clienteIds.includes(id));
    const samePlace = center !== null && (geofenceContains(location.geometry, center)
      || (geometry !== null && geofenceContains(geometry, centerOf(location.geometry))));
    return sameClient || samePlace ? [{ location, sameClient, samePlace }] : [];
  });
}
