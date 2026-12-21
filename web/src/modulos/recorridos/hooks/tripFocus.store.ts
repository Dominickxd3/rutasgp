import { useSyncExternalStore } from 'react';

/**
 * Selección compartida entre el panel de Recorridos y el mapa: la parada elegida
 * (desde cualquiera de los dos) y el instante del reproductor.
 */
export interface TripFocus {
  /** Número de parada (1 = la primera del recorrido) o null. */
  stop: number | null;
  /** Quién la eligió: el mapa no se mueve si la eligieron tocándola en el mapa. */
  stopFrom: 'map' | 'panel' | null;
  /** Instante del reproductor (ms) o null si no se está reproduciendo ni explorando. */
  playTime: number | null;
}

const EMPTY: TripFocus = { stop: null, stopFrom: null, playTime: null };
let state: TripFocus = EMPTY;
const listeners = new Set<() => void>();

function set(next: Partial<TripFocus>): void {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const tripFocus = {
  selectStop: (stop: number | null, from: 'map' | 'panel') => set({ stop, stopFrom: stop === null ? null : from }),
  setPlayTime: (playTime: number | null) => set({ playTime }),
  reset: () => { if (state !== EMPTY) { state = EMPTY; listeners.forEach((listener) => listener()); } },
};

export function useTripFocus(): TripFocus {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => state,
  );
}
