import { BadRequestException } from '@nestjs/common';

import type { LatLng } from '../tipos/geofence.types';

/** Geocerca de sede lista para guardar: siempre polígono (el algoritmo de planta solo evalúa polígonos). */
export interface PlantGeofenceInput {
  name: string;
  sedeId: number;
  vertices: LatLng[];
}

const MAX_VERTICES = 200;
const CIRCLE_SIDES = 48;
const EARTH_RADIUS_M = 6_371_000;

function validPoint(value: unknown): value is LatLng {
  const point = value as Partial<LatLng> | null;
  return typeof point?.latitude === 'number' && typeof point?.longitude === 'number'
    && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;
}

/** Círculo → polígono regular de 48 lados (mismo criterio de distancia que el resto del sistema). */
export function circleToPolygon(center: LatLng, radiusMeters: number, sides = CIRCLE_SIDES): LatLng[] {
  const lat = (center.latitude * Math.PI) / 180;
  const lon = (center.longitude * Math.PI) / 180;
  const angular = radiusMeters / EARTH_RADIUS_M;
  return Array.from({ length: sides }, (_, index) => {
    const bearing = (2 * Math.PI * index) / sides;
    const lat2 = Math.asin(Math.sin(lat) * Math.cos(angular) + Math.cos(lat) * Math.sin(angular) * Math.cos(bearing));
    const lon2 = lon + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat), Math.cos(angular) - Math.sin(lat) * Math.sin(lat2));
    return { latitude: (lat2 * 180) / Math.PI, longitude: (lon2 * 180) / Math.PI };
  });
}

/** Valida el cuerpo de alta o cambio de una geocerca de sede. */
export function parsePlantGeofence(body: unknown): PlantGeofenceInput {
  const value = (body ?? {}) as Record<string, unknown>;
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!name || name.length > 100) throw new BadRequestException('El nombre es obligatorio (máximo 100 caracteres).');
  const sedeId = Number(value.sedeId);
  if (!Number.isInteger(sedeId) || sedeId <= 0) throw new BadRequestException('Indica la sede.');
  const geometry = (value.geometry ?? {}) as Record<string, unknown>;
  if (geometry.shape === 'circle') {
    const radius = Number(geometry.radius);
    const center = { latitude: Number(geometry.latitude), longitude: Number(geometry.longitude) };
    if (!validPoint(center) || !Number.isFinite(radius) || radius < 10 || radius > 5_000) {
      throw new BadRequestException('Círculo no válido (radio entre 10 m y 5 km).');
    }
    return { name, sedeId, vertices: circleToPolygon(center, radius) };
  }
  const vertices = Array.isArray(geometry.vertices) ? geometry.vertices : [];
  if (geometry.shape !== 'polygon' || vertices.length < 3 || vertices.length > MAX_VERTICES || !vertices.every(validPoint)) {
    throw new BadRequestException(`El polígono necesita entre 3 y ${MAX_VERTICES} vértices válidos.`);
  }
  return { name, sedeId, vertices: vertices.map((point) => ({ latitude: point.latitude, longitude: point.longitude })) };
}
