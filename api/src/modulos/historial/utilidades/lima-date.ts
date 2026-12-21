/** Lima está en UTC-5 todo el año (sin horario de verano). */
const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Fecha YYYY-MM-DD en Lima de `now`, movida `daysBack` días hacia atrás. */
export function limaDate(now: Date, daysBack = 0): string {
  return new Date(now.getTime() - LIMA_OFFSET_MS - daysBack * DAY_MS).toISOString().slice(0, 10);
}
