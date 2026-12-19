import type { MapUsage } from '../tipos/map-provider.types';

/** Google reinicia sus cuotas a medianoche del Pacífico. */
export function usagePeriod(now: Date): { day: string; month: string } {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return { day, month: day.slice(0, 7) };
}

/** Consumo vigente: los contadores vuelven a cero al cambiar de día o de mes. */
export function currentUsage(saved: Partial<MapUsage> | null, now: Date): MapUsage {
  const { day, month } = usagePeriod(now);
  return {
    day,
    dayTiles: saved?.day === day ? Number(saved.dayTiles) || 0 : 0,
    month,
    monthTiles: saved?.month === month ? Number(saved.monthTiles) || 0 : 0,
  };
}
