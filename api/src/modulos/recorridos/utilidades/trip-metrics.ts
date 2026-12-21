import { detectGpsStops, gpsDistanceMeters } from '../../../comun/gps/stop-detection';
import type { TripEndReason } from './trip-consolidation';
import type { DetectedStop, PositionPoint, TripSummary } from '../tipos/trip.types';

const haversineDistanceMeters = (lat1: number, lon1: number, lat2: number, lon2: number) =>
  gpsDistanceMeters({ latitude: lat1, longitude: lon1 }, { latitude: lat2, longitude: lon2 });

/** Un viaje abierto sin lecturas nuevas se considera incompleto, no en curso. */
const OPEN_TRIP_STALE_HOURS = 2;

/** Métricas de un recorrido a partir de sus lecturas, ordenadas por hora GPS. */
export function summarizeTripPoints(points: PositionPoint[]) {
  let distanceMeters = 0;
  let gapDistanceMeters = 0;
  let gapCount = 0;
  let totalGapSeconds = 0;

  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const curr = points[index];
    const dist = haversineDistanceMeters(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
    distanceMeters += dist;

    const sec = (curr.gpsDate.getTime() - prev.gpsDate.getTime()) / 1_000;
    const isStationaryHeartbeat = dist <= 40 && (curr.speed ?? 0) <= 3 && (prev.speed ?? 0) <= 3;
    if (sec > 180 && !isStationaryHeartbeat) {
      gapCount += 1;
      gapDistanceMeters += dist;
      totalGapSeconds += sec;
    }
  }

  const durationSeconds = Math.max(
    1,
    Math.round((points[points.length - 1].gpsDate.getTime() - points[0].gpsDate.getTime()) / 1_000),
  );
  const coveragePct = Math.max(
    0,
    Math.min(100, Number(((1 - totalGapSeconds / durationSeconds) * 100).toFixed(2))),
  );
  return { distanceMeters, gapDistanceMeters, gapCount, durationSeconds, coveragePct };
}

/**
 * Detecta paradas según las reglas del pretest/investigación:
 * Permanencia > 180 segundos en un radio de 40 metros con velocidad <= 3 km/h.
 */
export function detectTripStops(points: PositionPoint[], stopRadius = 40, stopSeconds = 180): DetectedStop[] {
  return detectGpsStops(points, {
    radiusMeters: stopRadius,
    minimumSeconds: stopSeconds,
    maximumSpeedKmh: 3,
    maximumStationaryGapSeconds: 900,
  });
}

export function resolveTripState(input: {
  isClosed: boolean;
  endReason: TripEndReason;
  gapCount: number;
  lastObservedAt: Date;
  now: number;
}): TripSummary['estado'] {
  if (input.isClosed) {
    return input.gapCount > 3 ? 'PARCIAL' : 'FINALIZADO';
  }

  if (input.endReason === 'SIGUIENTE_SALIDA') {
    return 'INCOMPLETO';
  }

  const staleMs = OPEN_TRIP_STALE_HOURS * 60 * 60 * 1_000;
  if (input.now - input.lastObservedAt.getTime() > staleMs) {
    return 'INCOMPLETO';
  }

  return 'EN_CURSO';
}
