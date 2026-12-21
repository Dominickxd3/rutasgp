import type { PlantMovement } from '../../geocercas/tipos/plant-movement.types';
import { isPhonePlate } from '../../celulares/utilidades/phone-comparison.utils';
import type { TripRecord } from '../tipos/trip.types';

/** Dónde está el camión respecto a la geocerca de planta. */
export type PlantPlace = 'FUERA' | 'PLANTA';
/** Paso del ciclo operativo: en planta → salida → en recorrido → retorno. */
export type CyclePhase = 'EN_PLANTA' | 'EN_RECORRIDO' | 'RETORNO';
export type PlaceFilter = 'all' | 'outside' | 'plant';

export interface TruckTrip {
  trip: TripRecord;
  /** 1 = primera salida del día. */
  number: number;
}

/** Todo lo que hizo un camión en el día, en una sola tarjeta. */
export interface TruckDay {
  plate: string;
  sedeName: string | null;
  /** Más reciente primero. */
  trips: TruckTrip[];
  place: PlantPlace;
  phase: CyclePhase;
  totalKm: number;
  totalStops: number;
  lastDeparture: string | null;
  lastReturn: string | null;
  /** Sin recorridos ni movimientos de planta en la fecha, y sin posición actual que sirva: no se sabe dónde estuvo. */
  placeUnknown?: boolean;
}

const normalize = (plate: string) => plate.trim().toUpperCase();

function placeOf(movement: PlantMovement | undefined, latest: TripRecord | undefined): PlantPlace {
  // La geocerca manda; sin datos de planta, un recorrido abierto significa que está fuera
  if (movement) return movement.place === 'RUTA' ? 'FUERA' : 'PLANTA';
  return latest?.estado === 'EN_CURSO' ? 'FUERA' : 'PLANTA';
}

function phaseOf(place: PlantPlace, latest: TripRecord | undefined): CyclePhase {
  if (latest?.estado === 'EN_CURSO') return 'EN_RECORRIDO';
  if (latest) return 'RETORNO';
  // Sin recorridos: o no salió, o su primera señal del día ya fue fuera de planta
  return place === 'FUERA' ? 'EN_RECORRIDO' : 'EN_PLANTA';
}

/**
 * Une los recorridos del día con la ubicación de cada camión respecto a la planta.
 * Incluye los camiones que no salieron (vienen solo de la geocerca). Los celulares
 * (placas CEL-) se excluyen: tienen su propia pestaña.
 */
export function buildTruckDays(trips: TripRecord[], movements: PlantMovement[]): TruckDay[] {
  const tripsByPlate = new Map<string, TripRecord[]>();
  for (const trip of trips) {
    if (isPhonePlate(trip.placa)) continue;
    const key = normalize(trip.placa);
    tripsByPlate.set(key, [...(tripsByPlate.get(key) ?? []), trip]);
  }
  const movementByPlate = new Map<string, PlantMovement>();
  for (const movement of movements) {
    if (movement.kind !== 'CAMION' || isPhonePlate(movement.plate)) continue;
    movementByPlate.set(normalize(movement.plate), movement);
  }

  const plates = new Set([...tripsByPlate.keys(), ...movementByPlate.keys()]);
  return [...plates].map((key) => {
    const chronological = [...(tripsByPlate.get(key) ?? [])]
      .sort((a, b) => a.fechaInicioUtc.localeCompare(b.fechaInicioUtc));
    const numbered = chronological.map((trip, index) => ({ trip, number: index + 1 })).reverse();
    const latest = numbered[0]?.trip;
    const movement = movementByPlate.get(key);
    const place = placeOf(movement, latest);
    const lastClosed = numbered.find(({ trip }) => trip.fechaFinUtc)?.trip;
    return {
      plate: latest?.placa.trim() ?? movement!.plate.trim(),
      sedeName: latest?.sedeNombre ?? movement?.sedeName ?? null,
      trips: numbered,
      place,
      phase: phaseOf(place, latest),
      totalKm: chronological.reduce((sum, trip) => sum + (trip.distanciaObservadaM ?? 0), 0) / 1000,
      totalStops: chronological.reduce((sum, trip) => sum + trip.cantidadParadas, 0),
      lastDeparture: latest?.fechaInicioUtc ?? null,
      lastReturn: lastClosed?.fechaFinUtc ?? null,
    };
  }).sort(compareTruckDays);
}

/** Fuera de planta primero (la salida más reciente arriba), luego los que volvieron, al final los que no salieron. */
function compareTruckDays(a: TruckDay, b: TruckDay): number {
  const rank = (day: TruckDay) => (day.place === 'FUERA' ? 0 : day.trips.length > 0 ? 1 : 2);
  const moment = (day: TruckDay) => (day.place === 'FUERA' ? day.lastDeparture : day.lastReturn) ?? '';
  return rank(a) - rank(b) || moment(b).localeCompare(moment(a)) || a.plate.localeCompare(b.plate);
}

export function countByPlace(days: TruckDay[]): { total: number; outside: number; plant: number } {
  const known = days.filter((day) => !day.placeUnknown);
  const outside = known.filter((day) => day.place === 'FUERA').length;
  return { total: days.length, outside, plant: known.length - outside };
}

/**
 * Agrega los camiones de la flota que no tuvieron recorridos ni movimientos de planta en la
 * fecha (si no, el panel mostraría menos camiones que «En vivo»). `place` es su ubicación
 * actual (solo vale para hoy); `null` si no se sabe.
 */
export function addFleetTrucks(days: TruckDay[], fleet: Array<{ plate: string; place: PlantPlace | null }>): TruckDay[] {
  const known = new Set(days.map((day) => normalize(day.plate)));
  const extra: TruckDay[] = [];
  for (const { plate, place } of fleet) {
    const key = normalize(plate);
    if (known.has(key) || isPhonePlate(plate)) continue;
    known.add(key);
    extra.push({
      plate: plate.trim(), sedeName: null, trips: [], place: place ?? 'PLANTA', phase: 'EN_PLANTA',
      totalKm: 0, totalStops: 0, lastDeparture: null, lastReturn: null, placeUnknown: place === null,
    });
  }
  extra.sort((a, b) => a.plate.localeCompare(b.plate));
  return extra.length ? [...days, ...extra] : days;
}

export function filterTruckDays(days: TruckDay[], filter: PlaceFilter, search: string): TruckDay[] {
  const query = search.trim().toLowerCase();
  return days.filter((day) =>
    (filter === 'all' || (!day.placeUnknown && (filter === 'outside') === (day.place === 'FUERA')))
    && (!query || day.plate.toLowerCase().includes(query) || (day.sedeName?.toLowerCase().includes(query) ?? false)));
}

export function tripsCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'recorrido' : 'recorridos'}`;
}

/** Resumen de una línea: «Salida 15:07 · 3 recorridos», «Retorno 12:40 · 1 recorrido» o «Sin salidas». */
export function truckSubtitle(day: TruckDay, formatTime: (iso: string | null) => string): string {
  if (day.trips.length === 0) return day.place === 'FUERA' ? 'Fuera de planta desde antes del día' : 'Sin salidas';
  const moment = day.place === 'FUERA' || !day.lastReturn
    ? `Salida ${formatTime(day.lastDeparture)}`
    : `Retorno ${formatTime(day.lastReturn)}`;
  return `${moment} · ${tripsCountLabel(day.trips.length)}`;
}

/** Duración del recorrido; si sigue en curso, hasta ahora. */
export function tripDurationSeconds(trip: TripRecord, now: number): number | null {
  if (trip.duracionSegundos !== null && trip.fechaFinUtc) return trip.duracionSegundos;
  const start = Date.parse(trip.fechaInicioUtc);
  return Number.isNaN(start) ? trip.duracionSegundos : Math.max(0, Math.round((now - start) / 1000));
}

/** Coordenadas legibles: 5 decimales ≈ 1 m. */
export function formatCoordinates(latitude: number | null | undefined, longitude: number | null | undefined): string | null {
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) return null;
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

/** Fecha corta del día de Lima: «19/12/2026». */
export function formatDate(iso: string | null): string {
  if (!iso) return '--/--/----';
  return new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export interface TruckDayMetrics {
  km: number;
  /** Suma de la duración de sus recorridos (los abiertos, hasta ahora). */
  outsideSeconds: number;
  stops: number;
  /** Cobertura GPS ponderada por la duración de cada recorrido; null sin recorridos. */
  coveragePct: number | null;
}

/** Métricas del día de un camión para su ficha. */
export function truckDayMetrics(day: Pick<TruckDay, 'trips' | 'totalKm' | 'totalStops'>, now: number): TruckDayMetrics {
  let outsideSeconds = 0;
  let weighted = 0;
  let weight = 0;
  for (const { trip } of day.trips) {
    const seconds = tripDurationSeconds(trip, now) ?? 0;
    outsideSeconds += seconds;
    if (trip.coberturaGpsPct !== null) {
      const w = Math.max(seconds, 1);
      weighted += trip.coberturaGpsPct * w;
      weight += w;
    }
  }
  return {
    km: day.totalKm,
    outsideSeconds,
    stops: day.totalStops,
    coveragePct: weight > 0 ? weighted / weight : null,
  };
}
