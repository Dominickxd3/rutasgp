import { useSyncExternalStore } from 'react';

import { fetchNotifications } from '../servicios/notifications.service';
import { sonarAviso, tocarTimbre } from '../servicios/sonido.service';
import type { FleetAlert } from '../utilidades/fleet-alerts';
import { DAY_MS, limaDayStart } from '../utilidades/notification-dates';
import {
  mergeAlerts, replaceRange, sameEvent, toAnnounce, withRead, type ReadState, type StoredAlert,
} from '../utilidades/notification-history';

export interface FleetNotification extends StoredAlert { read: boolean }

const MUTED_KEY = 'gp.notificaciones.silencio';
const SOUND_KEY = 'gp.notificaciones.sonido';
const READ_KEY = 'gp.notificaciones.leidas';
/** Cubre lo que el servidor confirma tarde al cambiar de día. */
const OVERLAP_MS = 60 * 60_000;

function load(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* sin almacenamiento */ }
}

/** Lo leído se recuerda en este navegador. La primera vez, lo anterior no cuenta como pendiente. */
function loadRead(): ReadState {
  try {
    const saved = JSON.parse(load(READ_KEY) ?? 'null') as Partial<ReadState> | null;
    if (saved && typeof saved.until === 'number' && Array.isArray(saved.ids)) return { until: saved.until, ids: saved.ids };
  } catch { /* dato dañado: se empieza de nuevo */ }
  const first = { until: Date.now(), ids: [] };
  save(READ_KEY, JSON.stringify(first));
  return first;
}

/** Del servidor (historial permanente) y lo detectado en esta pestaña que aún no llega de allí. */
let stored: StoredAlert[] = [];
let live: StoredAlert[] = [];
let read = loadRead();
let nextLive = 1;

let state = {
  items: [] as FleetNotification[], unread: 0, muted: load(MUTED_KEY) === '1', open: false,
  sound: load(SOUND_KEY) !== '0',
  /** Veces que llegó algo nuevo: mueve la campana. */
  rings: 0,
  /** Días que se están pidiendo al servidor. */
  loading: 0, error: null as string | null, loaded: false,
};
const listeners = new Set<() => void>();
function update(change: Partial<typeof state>): void {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}
function refreshItems(change: Partial<typeof state> = {}): void {
  const items = mergeAlerts(stored, live, read);
  update({ items, unread: items.filter((item) => !item.read).length, ...change });
}
function setRead(next: ReadState): void {
  read = next;
  save(READ_KEY, JSON.stringify(read));
  refreshItems();
}

export function useFleetNotifications() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => state);
}

/** Devuelve si se pudo leer. */
async function loadRange(from: number, to: number): Promise<boolean> {
  update({ loading: state.loading + 1 });
  try {
    const loaded = await fetchNotifications(from, to);
    stored = replaceRange(stored, loaded, from, to);
    refreshItems({ loading: state.loading - 1, error: null, loaded: true });
    return true;
  } catch (error) {
    update({ loading: state.loading - 1, error: error instanceof Error ? error.message : 'No se pudo leer el historial.' });
    return false;
  }
}

/** Vuelve a leer las novedades de hoy. */
export const loadToday = () => loadRange(limaDayStart(Date.now()) - OVERLAP_MS, Date.now());
/** Lee el día completo que empieza en `start`. */
export const loadDay = (start: number) => loadRange(start, Math.min(start + DAY_MS - 1, Date.now()));

let known: Set<string> | null = null;
/** Novedades del servidor que esta pestaña no ha avisado. La primera lectura solo se memoriza: al abrir la web no se avisa de lo anterior. */
export function takeFresh(): StoredAlert[] {
  const fresh = known ? toAnnounce(stored, known, live, Date.now()) : [];
  known = new Set([...(known ?? []), ...stored.map(({ id }) => id)]);
  return fresh;
}
/** Quita lo que el servidor ya informó. */
export const notStored = (alerts: FleetAlert[]) => alerts.filter((alert) => !stored.some((item) => sameEvent(item, alert)));

export function addNotifications(alerts: FleetAlert[]): void {
  live = [...alerts.map((alert) => ({ ...alert, id: `vivo-${Date.now()}-${nextLive++}` })), ...live];
  refreshItems();
}
/** Llegó una novedad: la campana se mueve y, si no está en silencio, suena. */
export function ring(): void {
  update({ rings: state.rings + 1 });
  if (state.sound) sonarAviso();
}
export const markRead = (id: string) => setRead(withRead(read, id));
export const markAllRead = () => setRead({ until: Date.now(), ids: [] });
export const toggleNotifications = () => update({ open: !state.open });
export const openNotifications = () => update({ open: true });
export const closeNotifications = () => update({ open: false });
/** Con el panel abierto la novedad ya se ve ahí: no hace falta otro aviso encima. */
export const isQuiet = () => state.muted || state.open;
export function setMuted(muted: boolean): void {
  save(MUTED_KEY, muted ? '1' : '0');
  update({ muted });
}
export function setSound(sound: boolean): void {
  save(SOUND_KEY, sound ? '1' : '0');
  update({ sound });
  // Al activarlo se escucha cómo suena
  if (sound) tocarTimbre();
}
