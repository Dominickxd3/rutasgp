import type { FleetAlert } from './fleet-alerts';

export interface StoredAlert extends FleetAlert { id: string }

/** El servidor confirma la novedad con su propia hora; más lejos que esto ya es otro hecho. */
const SAME_EVENT_MS = 20 * 60_000;
const MAX_READ_IDS = 500;

/** Lo ya leído: todo hasta `until`, más las marcadas una por una. */
export interface ReadState { until: number; ids: string[] }

export function isRead(alert: StoredAlert, read: ReadState): boolean {
  return alert.at <= read.until || read.ids.includes(alert.id);
}

export const withRead = (read: ReadState, id: string): ReadState =>
  ({ ...read, ids: [...read.ids.filter((item) => item !== id), id].slice(-MAX_READ_IDS) });

/** Cambia lo guardado de un periodo por lo que acaba de responder el servidor. */
export function replaceRange(stored: StoredAlert[], loaded: StoredAlert[], from: number, to: number): StoredAlert[] {
  const ids = new Set(loaded.map(({ id }) => id));
  return [...stored.filter(({ id, at }) => !ids.has(id) && (at < from || at > to)), ...loaded].sort((a, b) => b.at - a.at);
}

/**
 * Historial del servidor más lo recién detectado en esta pestaña. La misma novedad no sale
 * dos veces: queda la del servidor, y si ya se había leído sigue leída.
 */
export function mergeAlerts(stored: StoredAlert[], live: StoredAlert[], read: ReadState): Array<StoredAlert & { read: boolean }> {
  const pending = [...live];
  const merged = stored.map((alert) => {
    const twin = pending.findIndex((item) =>
      item.kind === alert.kind && item.unitId === alert.unitId && Math.abs(item.at - alert.at) <= SAME_EVENT_MS);
    const matched = twin < 0 ? null : pending.splice(twin, 1)[0];
    return { ...alert, read: isRead(alert, read) || (matched !== null && isRead(matched, read)) };
  });
  return [...merged, ...pending.map((alert) => ({ ...alert, read: isRead(alert, read) }))].sort((a, b) => b.at - a.at);
}
