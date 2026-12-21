import type { ClientGeofenceGeometry, ClientGeofencePoint } from '../validaciones/client-geofences.validation';

const EARTH_RADIUS_M = 6_371_000;
/** Sin lecturas dentro por más de este tiempo, se considera que salió y volvió a entrar (un camión estacionado reporta cada 5–15 min). */
export const VISIT_BREAK_MS = 20 * 60_000;

export interface ZoneReading { vehicleId: number; plate: string; latitude: number; longitude: number; time: Date }

export interface ZoneVisit {
  vehicleId: number;
  plate: string;
  entry: string;
  exit: string;
  dwellSeconds: number;
  readings: number;
  /** La última lectura del día sigue dentro: todavía no salió (o el día no terminó). */
  open: boolean;
}

function distanceMeters(a: ClientGeofencePoint, b: ClientGeofencePoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Rectángulo que contiene la zona, para filtrar lecturas en SQL antes del cálculo exacto. */
export function zoneBounds(geometry: ClientGeofenceGeometry) {
  if (geometry.shape === 'circle') {
    const dLat = geometry.radius / 111_320;
    const dLon = geometry.radius / (111_320 * Math.cos((geometry.latitude * Math.PI) / 180));
    return { minLat: geometry.latitude - dLat, maxLat: geometry.latitude + dLat,
      minLon: geometry.longitude - dLon, maxLon: geometry.longitude + dLon };
  }
  const lats = geometry.vertices.map((v) => v.latitude);
  const lons = geometry.vertices.map((v) => v.longitude);
  return { minLat: Math.min(...lats), maxLat: Math.max(...lats), minLon: Math.min(...lons), maxLon: Math.max(...lons) };
}

export function insideZone(geometry: ClientGeofenceGeometry, point: ClientGeofencePoint): boolean {
  if (geometry.shape === 'circle') return distanceMeters(geometry, point) <= geometry.radius;
  let inside = false;
  const v = geometry.vertices;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const crosses = (v[i].latitude > point.latitude) !== (v[j].latitude > point.latitude)
      && point.longitude < ((v[j].longitude - v[i].longitude) * (point.latitude - v[i].latitude))
        / (v[j].latitude - v[i].latitude) + v[i].longitude;
    if (crosses) inside = !inside;
  }
  return inside;
}

/**
 * Agrupa las lecturas dentro de la zona en visitas por vehículo: entrada = primera
 * lectura dentro, salida = última; un hueco de más de 20 minutos separa dos visitas.
 * Devuelve las visitas más recientes primero.
 */
export function zoneVisits(geometry: ClientGeofenceGeometry, readings: ZoneReading[], dayEnd: Date): ZoneVisit[] {
  const byVehicle = new Map<number, ZoneReading[]>();
  for (const reading of readings) {
    if (!insideZone(geometry, reading)) continue;
    const list = byVehicle.get(reading.vehicleId) ?? [];
    list.push(reading);
    byVehicle.set(reading.vehicleId, list);
  }
  const visits: ZoneVisit[] = [];
  for (const list of byVehicle.values()) {
    list.sort((a, b) => a.time.getTime() - b.time.getTime());
    let start = list[0];
    let last = list[0];
    let count = 1;
    const close = (open: boolean) => visits.push({
      vehicleId: start.vehicleId, plate: start.plate, entry: start.time.toISOString(), exit: last.time.toISOString(),
      dwellSeconds: Math.round((last.time.getTime() - start.time.getTime()) / 1000), readings: count, open,
    });
    for (const reading of list.slice(1)) {
      if (reading.time.getTime() - last.time.getTime() > VISIT_BREAK_MS) {
        close(false);
        start = reading;
        count = 0;
      }
      last = reading;
      count += 1;
    }
    close(dayEnd.getTime() - last.time.getTime() <= VISIT_BREAK_MS);
  }
  return visits.sort((a, b) => b.entry.localeCompare(a.entry));
}
