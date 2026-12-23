import type { ViajeProgramado } from '../tipos/programacion.types';

const HORA_MS = 3_600_000;
export interface Movimiento { tipo: 'SALIDA' | 'ENTRADA'; at: Date }

/** Movimientos que pueden ser de un viaje: salidas de ese día en Lima y regresos hasta el mediodía siguiente. */
export function movimientosDelViaje(date: string, movimientos: Movimiento[]): Pick<ViajeProgramado, 'exits' | 'entries'> {
  const inicio = Date.parse(`${date}T05:00:00Z`);
  const deTipo = (buscado: Movimiento['tipo'], horas: number) => movimientos
    .filter(({ tipo, at }) => tipo === buscado && at.getTime() >= inicio && at.getTime() < inicio + horas * HORA_MS)
    .map(({ at }) => at.toISOString());
  return { exits: deTipo('SALIDA', 24), entries: deTipo('ENTRADA', 36) };
}
