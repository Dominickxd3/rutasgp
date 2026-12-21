import { distanceMeters, type TrackPoint } from './track-comparison';

/** Entre dos lecturas separadas hasta este tiempo se calcula la posición intermedia. */
const INTERPOLATION_MS = 3 * 60_000;
/** Un equipo quieto reporta poco: si no se movió, sigue en el mismo lugar. */
const STILL_GAP_MS = 30 * 60_000;
const STILL_METERS = 60;
/** Avance en dos minutos que distingue viajar de la vibración del GPS estando quieto. */
const TRAVEL_WINDOW_MS = 2 * 60_000;
const TRAVEL_METERS = 200;
/** Margen por la hora distinta de cada lectura cuando ambos van en movimiento. */
const COMPANION_METERS = 250;
/** Bajo techo el celular salta unos 300 m sin moverse: menos que esto no es un viaje. */
const LEFT_PLACE_METERS = 600;
const MINIMUM_SAMPLES = 8;
const MINIMUM_RATIO = 0.6;

export type CompanionStatus =
  /** Viaja con su camión asignado. */
  | 'CON_ASIGNADO'
  /** Viaja con un camión distinto del asignado (o no tiene asignado). */
  | 'OTRO_CAMION'
  /** Su camión salió y el celular no se movió. */
  | 'SE_QUEDO'
  /** Su camión va por otro lado y no se reconoce con cuál viaja el celular. */
  | 'SEPARADO'
  /** Nadie viajó o faltan lecturas simultáneas: no se afirma nada. */
  | 'SIN_EVIDENCIA';

export interface PhoneCompanion {
  status: CompanionStatus;
  /** Camión con el que viajó el celular, aunque no sea el asignado. */
  vehicleId: number | null;
  plate: string | null;
  /** % de los viajes del celular hechos junto a ese camión. */
  matchPct: number | null;
  /** Primera lectura en que el camión asignado ya viajaba sin el celular. */
  separatedAt: string | null;
}

export interface TruckTrack {
  vehicleId: number;
  plate: string;
  points: TrackPoint[];
}

type Position = Pick<TrackPoint, 'latitude' | 'longitude'>;

/** Posición en un instante, o null si las lecturas no alcanzan para saberla. */
export function positionAt(points: TrackPoint[], time: number): Position | null {
  if (!points.length || time < points[0].time || time > points[points.length - 1].time) return null;
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle].time <= time) low = middle;
    else high = middle;
  }
  const before = points[low];
  const after = points[high];
  const gap = after.time - before.time;
  if (gap <= 0) return before;
  if (gap > INTERPOLATION_MS) {
    return gap <= STILL_GAP_MS && distanceMeters(before, after) <= STILL_METERS ? before : null;
  }
  const ratio = (time - before.time) / gap;
  return {
    latitude: before.latitude + (after.latitude - before.latitude) * ratio,
    longitude: before.longitude + (after.longitude - before.longitude) * ratio,
  };
}

const metersBetween = (a: Position, b: Position) =>
  distanceMeters({ ...a, time: 0, speedKmh: null }, { ...b, time: 0, speedKmh: null });

/** Lecturas tomadas mientras el equipo viajaba de verdad. */
export function travelReadings(points: TrackPoint[]): TrackPoint[] {
  return points.filter((point) => {
    const earlier = positionAt(points, point.time - TRAVEL_WINDOW_MS);
    return earlier !== null && metersBetween(earlier, point) >= TRAVEL_METERS;
  });
}

/** ¿Salió de verdad del lugar donde pasó más tiempo? */
export function leftPlace(points: TrackPoint[]): boolean {
  if (points.length < 2) return false;
  const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
  const center = {
    latitude: median(points.map((point) => point.latitude)),
    longitude: median(points.map((point) => point.longitude)),
  };
  return points.some((point) => metersBetween(center, point) >= LEFT_PLACE_METERS);
}

function togetherRatio(travel: TrackPoint[], other: TrackPoint[]): number {
  const together = travel.filter((point) => {
    const position = positionAt(other, point.time);
    return position !== null && metersBetween(position, point) <= COMPANION_METERS;
  });
  return travel.length ? together.length / travel.length : 0;
}

/** Lecturas del camión en viaje, indicando si el celular iba con él. */
function truckTravelWithPhone(phone: TrackPoint[], truck: TrackPoint[]): Array<{ time: number; together: boolean }> {
  return travelReadings(truck)
    .map((point) => ({ point, position: positionAt(phone, point.time) }))
    .filter((item): item is { point: TrackPoint; position: Position } => item.position !== null)
    .map(({ point, position }) => ({ time: point.time, together: metersBetween(position, point) <= COMPANION_METERS }));
}

/** % del viaje del camión con el celular a bordo. Estar estacionados juntos no cuenta. */
export function travelTogetherPct(phone: TrackPoint[], truck: TrackPoint[]): number | null {
  const readings = truckTravelWithPhone(phone, truck);
  return readings.length ? Math.round((readings.filter((item) => item.together).length / readings.length) * 100) : null;
}

/** Reconoce con qué camión viajó el celular comparando solo los momentos en movimiento. */
export function findCompanion(
  phone: TrackPoint[],
  trucks: TruckTrack[],
  assignedVehicleId: number | null,
): PhoneCompanion {
  const unknown: PhoneCompanion = {
    status: 'SIN_EVIDENCIA', vehicleId: null, plate: null, matchPct: null, separatedAt: null,
  };
  const phoneTravel = leftPlace(phone) ? travelReadings(phone) : [];

  let companion: Pick<PhoneCompanion, 'vehicleId' | 'plate' | 'matchPct'> | null = null;
  if (phoneTravel.length >= MINIMUM_SAMPLES) {
    const ranked = trucks
      .map((truck) => ({ truck, ratio: togetherRatio(phoneTravel, truck.points) }))
      .sort((a, b) => b.ratio - a.ratio);
    const [best, second] = ranked;
    // Dos camiones en caravana no permiten decidir cuál lleva el celular.
    if (best && best.ratio >= MINIMUM_RATIO && best.ratio - (second?.ratio ?? 0) >= 0.15) {
      companion = {
        vehicleId: best.truck.vehicleId, plate: best.truck.plate, matchPct: Math.round(best.ratio * 100),
      };
    }
  }
  if (companion && companion.vehicleId !== assignedVehicleId) {
    return { ...unknown, ...companion, status: 'OTRO_CAMION' };
  }

  // Estado actual del asignado: sus últimas lecturas en viaje, no el promedio del día.
  const assigned = trucks.find((truck) => truck.vehicleId === assignedVehicleId);
  const comparable = assigned ? truckTravelWithPhone(phone, assigned.points) : [];
  const latest = comparable.slice(-MINIMUM_SAMPLES);
  if (latest.length === MINIMUM_SAMPLES && latest.every((item) => !item.together)) {
    const lastTogether = comparable.map((item) => item.together).lastIndexOf(true);
    const separatedAt = comparable[lastTogether + 1].time;
    const phoneMoved = phoneTravel.some((point) => point.time >= separatedAt);
    return {
      ...unknown, status: phoneMoved ? 'SEPARADO' : 'SE_QUEDO', separatedAt: new Date(separatedAt).toISOString(),
    };
  }
  return companion ? { ...unknown, ...companion, status: 'CON_ASIGNADO' } : unknown;
}
