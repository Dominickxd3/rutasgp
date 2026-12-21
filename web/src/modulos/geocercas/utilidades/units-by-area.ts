import { distanceToPolygonMeters, distanceMeters } from '../../../utilidades/geo';
import type { Geofence } from '../tipos/geofence.types';

/** Igual que PLANT_EDGE_METERS en la API: un camión estacionado junto a la sede sigue en ella. */
export const SEDE_EDGE_METERS = 30;

interface UnitPosition { latitud: number; longitud: number; velocidad?: number }

/** Metros hasta la geocerca; 0 si está dentro. */
function distanceTo(geofence: Geofence, unit: UnitPosition): number {
  const point = { latitude: unit.latitud, longitude: unit.longitud };
  return geofence.shape === 'circle'
    ? Math.max(0, distanceMeters(geofence, point) - geofence.radius)
    : distanceToPolygonMeters(point, geofence.vertices);
}

/**
 * Sede donde está el vehículo. El GPS se desvía unos metros: si está parado a 30 m o menos
 * del borde también cuenta (uno que pasa por la calle, no). Entre dos sedes, la más cercana.
 */
export function sedeOf(unit: UnitPosition, sedes: Geofence[]): Geofence | null {
  let best: { sede: Geofence; distance: number } | null = null;
  for (const sede of sedes) {
    const distance = distanceTo(sede, unit);
    if (distance > (unit.velocidad === 0 ? SEDE_EDGE_METERS : 0)) continue;
    if (!best || distance < best.distance) best = { sede, distance };
  }
  return best?.sede ?? null;
}

/** Vehículos de cada sede; cada uno cuenta en una sola. */
export function unitsBySede<T extends UnitPosition>(units: T[], sedes: Geofence[]): Map<Geofence, T[]> {
  const result = new Map<Geofence, T[]>();
  for (const unit of units) {
    const sede = sedeOf(unit, sedes);
    if (sede) result.set(sede, [...(result.get(sede) ?? []), unit]);
  }
  return result;
}
