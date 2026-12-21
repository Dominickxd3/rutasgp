const LIMA = 'America/Lima';
const dayMonth = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: LIMA });
const dayMonthYear = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: LIMA });
const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: LIMA });

function parsed(value: string | null | undefined): Date | null {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

export function formatDay(value: string | null | undefined): string {
  const date = parsed(value);
  return date ? dayMonth.format(date) : '—';
}
export function formatClock(value: string | null | undefined): string {
  const date = parsed(value);
  return date ? clock.format(date) : '—';
}
/** «16 dic. 2026 · 09:46» */
export function formatMoment(value: string | null | undefined): string {
  const date = parsed(value);
  return date ? `${dayMonthYear.format(date)} · ${clock.format(date)}` : '—';
}

/** «Hace 3 min», «Hace 2 h», «Hace 4 d». Un reloj del celular algo adelantado cuenta como ahora. */
export function formatAgo(value: string | null | undefined, now: number): string {
  const date = parsed(value);
  if (!date) return 'Sin registro';
  const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60_000);
  if (minutes < 1) return 'Hace un momento';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `Hace ${hours} h` : `Hace ${Math.floor(hours / 24)} d`;
}

export interface DeviceModel { maker: string | null; model: string | null; system: string | null; name: string }

/** La app informa «SAMSUNG SM-A235M (Android 14)»: se separa en fabricante, modelo y sistema. */
export function parseModel(raw: string | null): DeviceModel {
  const text = raw?.trim() ?? '';
  if (!text) return { maker: null, model: null, system: null, name: 'Modelo desconocido' };
  const system = /\(([^)]+)\)\s*$/.exec(text)?.[1] ?? null;
  const [first, ...rest] = text.replace(/\s*\([^)]*\)\s*$/, '').split(/\s+/);
  const maker = first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  const model = rest.join(' ') || null;
  return { maker, model, system, name: model ? `${maker} ${model}` : maker };
}
