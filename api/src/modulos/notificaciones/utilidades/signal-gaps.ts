/** Minutos sin reporte para dar la señal por perdida (el mismo valor que usa la web). */
export const SIGNAL_LOST_MS = 30 * 60_000;
/** Un celular que iba en marcha se avisa antes: detenido envía menos seguido, en ruta no debería callarse. */
export const SIGNAL_LOST_MOVING_MS = 10 * 60_000;
/** La recolección corre cada 30 s: un hueco mayor es del sistema, no del camión. */
const COLLECTOR_DOWN_MS = 5 * 60_000;

/** Silencio de un camión que tenía el motor encendido o se movía. `next` null = todavía no vuelve. */
export interface SignalGap { last: number; next: number | null }
export interface SignalChange { kind: 'sin-senal' | 'senal'; at: number }

/** Periodos en que el sistema no recogió posiciones, según las horas de las recolecciones correctas. */
export function collectorOutages(collections: number[], from: number, to: number): Array<{ from: number; to: number }> {
  const times = [from, ...collections.filter((time) => time > from && time < to).sort((a, b) => a - b), to];
  return times.slice(1).flatMap((time, index) =>
    (time - times[index] > COLLECTOR_DOWN_MS ? [{ from: times[index], to: time }] : []));
}

/**
 * Pérdida y recuperación de la señal dentro del periodo. Si en la media hora de silencio el
 * sistema estuvo sin recoger, no se puede afirmar que el camión perdió la señal.
 */
export function signalChanges(
  gap: SignalGap, outages: Array<{ from: number; to: number }>, from: number, to: number, limit = SIGNAL_LOST_MS,
): SignalChange[] {
  const lostAt = gap.last + limit;
  if (gap.next !== null && gap.next < lostAt) return [];
  if (outages.some((outage) => outage.from < lostAt && outage.to > gap.last)) return [];
  const changes: SignalChange[] = [{ kind: 'sin-senal', at: lostAt }];
  if (gap.next !== null) changes.push({ kind: 'senal', at: gap.next });
  return changes.filter(({ at }) => at >= from && at <= to);
}
