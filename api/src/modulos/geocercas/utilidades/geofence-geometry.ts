import type { LatLng, StoredGeofence } from '../tipos/geofence.types';

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function polygonContains(point: LatLng, vertices: LatLng[]): boolean {
  if (vertices.length < 3) return false;
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[i];
    const b = vertices[j];
    const crosses = (a.latitude > point.latitude) !== (b.latitude > point.latitude);
    if (!crosses) continue;
    const lonAtLat =
      ((b.longitude - a.longitude) * (point.latitude - a.latitude)) /
        (b.latitude - a.latitude) +
      a.longitude;
    if (point.longitude < lonAtLat) inside = !inside;
  }
  return inside;
}

export function distanceToSegmentMeters(point: LatLng, a: LatLng, b: LatLng): number {
  const latMid = (toRadians(a.latitude) + toRadians(b.latitude)) / 2;
  const mPerLat = 111132.954;
  const mPerLon = 111412.84 * Math.cos(latMid);

  const px = (point.longitude - a.longitude) * mPerLon;
  const py = (point.latitude - a.latitude) * mPerLat;
  const bx = (b.longitude - a.longitude) * mPerLon;
  const by = (b.latitude - a.latitude) * mPerLat;

  const abLenSq = bx * bx + by * by;
  if (abLenSq === 0) return Math.hypot(px, py);

  const t = Math.max(0, Math.min(1, (px * bx + py * by) / abLenSq));
  const projX = t * bx;
  const projY = t * by;

  return Math.hypot(px - projX, py - projY);
}

export function distanceToPolygonMeters(point: LatLng, vertices: LatLng[]): number {
  if (polygonContains(point, vertices)) return 0;
  let minDistance = Infinity;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const d = distanceToSegmentMeters(point, vertices[j], vertices[i]);
    if (d < minDistance) minDistance = d;
  }
  return minDistance;
}

/**
 * Evalúa si un punto se encuentra en la sede compuesta por múltiples geocercas.
 * Aplica tolerancia de 20 metros (histéresis espacial) cuando el estado previo es 'dentro'.
 */
export function isInsideSede(
  location: LatLng,
  geofencesOfSede: StoredGeofence[],
  toleranceMeters: number,
): { inside: boolean; matchingGeofenceId: string | null } {
  for (const geofence of geofencesOfSede) {
    if (geofence.tipoForma === 'POLIGONO') {
      if (polygonContains(location, geofence.vertices)) {
        return { inside: true, matchingGeofenceId: geofence.idGeocerca };
      }
      if (
        toleranceMeters > 0 &&
        distanceToPolygonMeters(location, geofence.vertices) <= toleranceMeters
      ) {
        return { inside: true, matchingGeofenceId: geofence.idGeocerca };
      }
    }
  }
  return { inside: false, matchingGeofenceId: null };
}

/** Distancia a la sede (0 dentro de cualquiera de sus polígonos) y la geocerca más cercana. */
export function distanceToSede(
  location: LatLng,
  geofencesOfSede: StoredGeofence[],
): { distance: number; geofenceId: string | null } {
  let nearest: { distance: number; geofenceId: string | null } = { distance: Infinity, geofenceId: null };
  for (const geofence of geofencesOfSede) {
    if (geofence.tipoForma !== 'POLIGONO' || geofence.vertices.length < 3) continue;
    const distance = distanceToPolygonMeters(location, geofence.vertices);
    if (distance < nearest.distance) nearest = { distance, geofenceId: geofence.idGeocerca };
  }
  return nearest;
}

export function groupBySede(geofences: StoredGeofence[]): Map<number, StoredGeofence[]> {
  const groups = new Map<number, StoredGeofence[]>();
  for (const geofence of geofences) {
    const group = groups.get(geofence.idSede);
    if (group) group.push(geofence);
    else groups.set(geofence.idSede, [geofence]);
  }
  return groups;
}
