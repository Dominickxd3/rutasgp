import type { FleetFilter, FleetUnit } from '../tipos/fleet.types';

export type UnitStatus = Exclude<FleetFilter, 'all'>;

export const unitStatusLabel: Record<UnitStatus, string> = {
  moving: 'En ruta',
  idle: 'En ralentí',
  stopped: 'Detenida',
};

/** En ralentí: motor encendido sin avanzar. */
export function getUnitStatus(unit: Pick<FleetUnit, 'velocidad' | 'motorEncendido'>): UnitStatus {
  if (unit.velocidad > 0) return 'moving';
  return unit.motorEncendido ? 'idle' : 'stopped';
}

export function countByStatus(units: FleetUnit[]): Record<FleetFilter, number> {
  const counts = { all: units.length, moving: 0, idle: 0, stopped: 0 };
  units.forEach((unit) => { counts[getUnitStatus(unit)] += 1; });
  return counts;
}
