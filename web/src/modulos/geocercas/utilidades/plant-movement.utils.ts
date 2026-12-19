import type { PlantMoment, PlantMovement, PlantTrip } from '../tipos/plant-movement.types';

const STALE_MS = 30 * 60_000;

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' });

export function momentLabel(moment: PlantMoment): string {
  return moment.between
    ? `entre ${clock(moment.between.from)} y ${clock(moment.between.to)}`
    : clock(moment.at);
}

export function departureLabel(trip: PlantTrip): string {
  return trip.departure ? `Salió ${momentLabel(trip.departure)}` : 'Su primera señal ya fue fuera de planta';
}

/** Tiempo fuera; nulo si falta un extremo o alguno no tiene hora exacta. */
export function timeOutside(trip: PlantTrip): string | null {
  if (!trip.departure || !trip.return || trip.departure.between || trip.return.between) return null;
  const minutes = Math.round((Date.parse(trip.return.at) - Date.parse(trip.departure.at)) / 60_000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
}

/** En un día pasado es dónde terminó; hoy, dónde está. */
export function placeLabel(movement: PlantMovement, isToday: boolean): string {
  if (movement.place === 'RUTA') return isToday ? 'Fuera de planta' : 'No volvió';
  return movement.place === 'CERCA' ? 'Cerca de planta' : 'En planta';
}

/** Aviso si hoy dejó de reportar: su estado es el de esa hora, no el de ahora. */
export function staleLabel(movement: PlantMovement, now: number): string | null {
  return now - Date.parse(movement.lastReadingAt) > STALE_MS
    ? `Sin señal desde las ${clock(movement.lastReadingAt)}`
    : null;
}

function lastMovement(movement: PlantMovement): string {
  const trip = movement.trips.at(-1);
  return trip?.return?.at ?? trip?.departure?.at ?? '';
}

/** Primero los de movimiento más reciente; al final los que no salieron. */
export function sortMovements(movements: PlantMovement[]): PlantMovement[] {
  return [...movements].sort(
    (a, b) => lastMovement(b).localeCompare(lastMovement(a)) || a.plate.localeCompare(b.plate),
  );
}
