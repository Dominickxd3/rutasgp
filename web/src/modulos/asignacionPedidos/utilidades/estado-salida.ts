import type { Departure } from '../tipos/schedule.types';

export type EstadoSalida = { label: string; complete: boolean };

/** Un camión queda completo cuando tiene hora, chofer y auxiliar. */
export function estadoSalida(departure?: Departure): EstadoSalida {
  if (!departure) return { label: 'Sin programar', complete: false };
  if (!departure.assistant) return { label: 'Falta auxiliar', complete: false };
  return { label: 'Programado', complete: true };
}
