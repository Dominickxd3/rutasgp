import type { FleetUnit } from '../tipos/fleet.types';
import { unitSignalDate } from '../../../utilidades/format';

/**
 * El estado de un vehículo tiene tres dimensiones independientes:
 * movimiento (aquí), ubicación (unit-location.utils) y comunicación GPS (aquí).
 */
export type UnitStatus = 'moving' | 'idle' | 'stopped';

export const unitStatusLabel: Record<UnitStatus, string> = {
  moving: 'En movimiento',
  idle: 'Parado con motor encendido',
  stopped: 'Motor apagado',
};

/** `idle` es lo que en flotas se llama ralentí: motor encendido sin avanzar. */
export function getUnitStatus(unit: Pick<FleetUnit, 'velocidad' | 'motorEncendido'>): UnitStatus {
  if (unit.velocidad > 0) return 'moving';
  return unit.motorEncendido ? 'idle' : 'stopped';
}

export function countByStatus(units: FleetUnit[]): Record<UnitStatus | 'all', number> {
  const counts = { all: units.length, moving: 0, idle: 0, stopped: 0 };
  units.forEach((unit) => { counts[getUnitStatus(unit)] += 1; });
  return counts;
}

export type CommunicationState = 'online' | 'late' | 'offline';

export const communicationLabel: Record<CommunicationState, string> = {
  online: 'En línea',
  late: 'Señal atrasada',
  offline: 'Sin comunicación',
};

/** Minutos sin reporte a partir de los cuales la señal se considera atrasada o perdida. */
export const LATE_SIGNAL_MIN = 5;
export const OFFLINE_SIGNAL_MIN = 30;

/** Minutos desde el último reporte GPS; null si no hay fecha válida. */
export function signalAgeMinutes(fecha: string | null, now = Date.now()): number | null {
  const date = unitSignalDate(fecha, now);
  return date ? Math.max(0, (now - date.getTime()) / 60_000) : null;
}

export function communicationState(fecha: string | null, now = Date.now()): CommunicationState {
  const age = signalAgeMinutes(fecha, now);
  if (age === null || age >= OFFLINE_SIGNAL_MIN) return 'offline';
  return age >= LATE_SIGNAL_MIN ? 'late' : 'online';
}

/** «hace aproximadamente 7 min», «hace aproximadamente 2 h». */
export function signalAgeText(minutes: number): string {
  if (minutes < 60) return `hace aproximadamente ${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 1_440) return `hace aproximadamente ${Math.round(minutes / 60)} h`;
  const days = Math.round(minutes / 1_440);
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

/** Color del marcador: sin comunicación prevalece sobre el movimiento. */
export type UnitMarkerState = UnitStatus | 'offline';

export function unitMarkerState(unit: Pick<FleetUnit, 'velocidad' | 'motorEncendido' | 'fecha'>, now = Date.now()): UnitMarkerState {
  return communicationState(unit.fecha, now) === 'offline' ? 'offline' : getUnitStatus(unit);
}
