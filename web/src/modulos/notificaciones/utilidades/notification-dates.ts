export const DAY_MS = 86_400_000;
const LIMA_OFFSET_MS = 5 * 3_600_000;

/** Medianoche de Lima (UTC-5, sin horario de verano) del día de ese instante. */
export function limaDayStart(at: number): number {
  return Math.floor((at - LIMA_OFFSET_MS) / DAY_MS) * DAY_MS + LIMA_OFFSET_MS;
}
const dayFormat = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', timeZone: 'America/Lima' });

/** «Ahora», «Hace 8 min», «Hace 2 h», «Hace 3 d». */
export function timeAgo(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'Ahora';
  if (minutes < 60) return `Hace ${minutes} min`;
  if (minutes < 1440) return `Hace ${Math.floor(minutes / 60)} h`;
  return `Hace ${Math.floor(minutes / 1440)} d`;
}

/** Agrupa por día de Lima, en el orden en que llegan: «Hoy», «Ayer» o la fecha. */
export function groupByDay<T extends { at: number }>(items: T[], now: number): Array<{ day: string; items: T[] }> {
  const today = dayFormat.format(now);
  const yesterday = dayFormat.format(now - DAY_MS);
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const date = dayFormat.format(item.at);
    const day = date === today ? 'Hoy' : date === yesterday ? 'Ayer' : date;
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  return [...groups].map(([day, ofDay]) => ({ day, items: ofDay }));
}
