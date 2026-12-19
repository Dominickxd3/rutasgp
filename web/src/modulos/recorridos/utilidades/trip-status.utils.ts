import type { TripRecord } from '../tipos/trip.types';

/** Un recorrido sin retorno observado no se presenta como completado. */
export function tripStatusLabel(status: TripRecord['estado']): string {
  if (status === 'EN_CURSO') return 'En ruta';
  if (status === 'INCOMPLETO') return 'Sin retorno';
  if (status === 'PARCIAL') return 'Con cortes GPS';
  return 'Completado';
}

/** Kilómetros sin señal de un recorrido; null si son tan pocos que no vale la pena avisar. */
export function noSignalKilometers(trip: Pick<TripRecord, 'distanciaSinSenalM'>): string | null {
  const meters = trip.distanciaSinSenalM ?? 0;
  return meters >= 500 ? (meters / 1000).toFixed(1) : null;
}

export function formatClockOffset(minutes: number): string {
  return minutes < 60 ? `${minutes} min` : `${Number((minutes / 60).toFixed(1))} h`;
}

/** "Recorrido 1 de 2" por idRecorrido, solo para camiones con más de una salida. */
export function numberTripsByPlate(
  trips: Array<Pick<TripRecord, 'idRecorrido' | 'placa' | 'fechaInicioUtc'>>,
): Map<number, string> {
  const byPlate = new Map<string, number[]>();
  for (const trip of [...trips].sort((a, b) => a.fechaInicioUtc.localeCompare(b.fechaInicioUtc))) {
    byPlate.set(trip.placa, [...(byPlate.get(trip.placa) ?? []), trip.idRecorrido]);
  }
  const labels = new Map<number, string>();
  for (const ids of byPlate.values()) {
    if (ids.length > 1) ids.forEach((id, index) => labels.set(id, `Recorrido ${index + 1} de ${ids.length}`));
  }
  return labels;
}

/** Junta las salidas de cada camión, la más reciente primero; los camiones en ruta van arriba. */
export function groupTripsByPlate<T extends Pick<TripRecord, 'placa' | 'fechaInicioUtc' | 'estado'>>(trips: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const trip of [...trips].sort((a, b) => b.fechaInicioUtc.localeCompare(a.fechaInicioUtc))) {
    groups.set(trip.placa, [...(groups.get(trip.placa) ?? []), trip]);
  }
  const isActive = (group: T[]) => group.some((trip) => trip.estado === 'EN_CURSO');
  return [...groups.values()].sort((a, b) => Number(isActive(b)) - Number(isActive(a))).flat();
}
