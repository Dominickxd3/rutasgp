import {
  distanceMeters, PAIR_WINDOW_MS, SEGMENT_GAP_MS, TOGETHER_RADIUS_M, trackKm, type TrackPoint,
} from '../../dispositivosMoviles/utilidades/track-comparison';

/** Misma regla que la cobertura del recorrido: quieto no es un corte. */
const STATIONARY_METERS = 40;
const STATIONARY_KMH = 3;
/** Un celular quieto reporta poco: si reaparece en el mismo sitio, no perdió el camino. */
const STILL_PHONE_MS = 30 * 60_000;
const STILL_PHONE_METERS = 60;

export interface CoverageSummary {
  /** % del recorrido con señal del camión. */
  truckPct: number;
  /** % sumando los cortes que el celular sí registró. */
  withPhonePct: number;
  cuts: number;
  coveredCuts: number;
  phoneMeters: number;
}

function closestInTime(points: TrackPoint[], time: number): TrackPoint | null {
  let best: TrackPoint | null = null;
  for (const point of points) {
    if (!best || Math.abs(point.time - time) < Math.abs(best.time - time)) best = point;
  }
  return best && Math.abs(best.time - time) <= PAIR_WINDOW_MS ? best : null;
}

/**
 * Lecturas del celular que cubren un corte del camión, o null si no lo prueban.
 * El celular debe estar junto al camión antes y después, y no tener a su vez un corte:
 * así no se dibuja como camión el paseo de una persona que se bajó con el teléfono.
 */
export function phoneReadingsForGap(before: TrackPoint, after: TrackPoint, phone: TrackPoint[]): TrackPoint[] | null {
  const start = closestInTime(phone, before.time);
  const end = closestInTime(phone, after.time);
  if (!start || !end || start.time >= end.time) return null;
  if (distanceMeters(start, before) > TOGETHER_RADIUS_M || distanceMeters(end, after) > TOGETHER_RADIUS_M) return null;

  const readings = phone.filter((point) => point.time >= start.time && point.time <= end.time);
  const continuous = readings.every((point, index) => {
    if (index === 0) return true;
    const previous = readings[index - 1];
    const silence = point.time - previous.time;
    return silence <= SEGMENT_GAP_MS
      || (silence <= STILL_PHONE_MS && distanceMeters(previous, point) <= STILL_PHONE_METERS);
  });
  return readings.length > 2 && continuous ? readings : null;
}

export function summarizeCoverage(
  points: TrackPoint[],
  covered: Map<number, TrackPoint[]>,
  gapSeconds: number,
): CoverageSummary | null {
  if (points.length < 2) return null;
  const total = (points[points.length - 1].time - points[0].time) / 1_000;
  if (total <= 0) return null;

  let lost = 0;
  let recovered = 0;
  let cuts = 0;
  let coveredCuts = 0;
  let phoneKm = 0;
  for (let index = 1; index < points.length; index += 1) {
    const before = points[index - 1];
    const after = points[index];
    const seconds = (after.time - before.time) / 1_000;
    const stationary = distanceMeters(before, after) <= STATIONARY_METERS
      && (before.speedKmh ?? 0) <= STATIONARY_KMH && (after.speedKmh ?? 0) <= STATIONARY_KMH;
    if (seconds <= gapSeconds || stationary) continue;
    cuts += 1;
    lost += seconds;
    const readings = covered.get(before.time);
    if (!readings) continue;
    coveredCuts += 1;
    recovered += seconds;
    phoneKm += trackKm(readings);
  }
  const percent = (missing: number) => Math.round((1 - missing / total) * 1_000) / 10;
  return {
    truckPct: percent(lost),
    withPhonePct: percent(lost - recovered),
    cuts,
    coveredCuts,
    phoneMeters: Math.round(phoneKm * 1_000),
  };
}
