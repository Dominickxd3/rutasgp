import type { Departure } from '../tipos/schedule.types';

export type EstadoSalida = { label: string; complete: boolean };

/** Queda completo con hora, chofer y auxiliar; si ya lleva pedidos (`faltaOrden`), también necesita su orden de despacho. */
export function estadoSalida(departure?: Departure, faltaOrden = false): EstadoSalida {
  if (!departure) return { label: 'Pendiente', complete: false };
  if (!departure.assistant) return { label: 'Falta auxiliar', complete: false };
  if (faltaOrden) return { label: 'Falta orden', complete: false };
  return { label: 'Programado', complete: true };
}
