import { useSyncExternalStore } from 'react';

export type AlertTone = 'success' | 'error' | 'warning' | 'info';

export interface AlertInput {
  tone: AlertTone;
  title: string;
  text?: string;
  /** Ícono propio (PrimeIcons) en lugar del animado de su tipo. */
  icon?: string;
  action?: { label: string; run: () => void };
}
export interface Alert extends AlertInput { id: number }

export interface ConfirmationInput {
  title: string;
  text?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** La acción quita algo o corta un acceso: botón rojo. */
  danger?: boolean;
}
interface Confirmation extends ConfirmationInput { resolve: (accepted: boolean) => void }

const MAX_VISIBLE = 4;
let state: { alerts: Alert[]; confirmation: Confirmation | null } = { alerts: [], confirmation: null };
let nextId = 1;
const listeners = new Set<() => void>();

function update(change: Partial<typeof state>): void {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useAlerts() {
  return useSyncExternalStore(subscribe, () => state);
}

/** Aviso en la esquina; se cierra solo. Con más de cuatro a la vez salen los más antiguos. */
export function notify(input: AlertInput): void {
  update({ alerts: [...state.alerts, { ...input, id: nextId++ }].slice(-MAX_VISIBLE) });
}
export const notifySuccess = (title: string, text?: string) => notify({ tone: 'success', title, text });
export const notifyError = (title: string, text?: string) => notify({ tone: 'error', title, text });

export function dismissAlert(id: number): void {
  update({ alerts: state.alerts.filter((alert) => alert.id !== id) });
}
export function dismissAllAlerts(): void {
  update({ alerts: [] });
}

/** Pregunta en una ventana y espera la respuesta: `if (!(await askConfirmation({…}))) return;`. */
export function askConfirmation(input: ConfirmationInput): Promise<boolean> {
  state.confirmation?.resolve(false);
  return new Promise((resolve) => update({ confirmation: { ...input, resolve } }));
}
export function answerConfirmation(accepted: boolean): void {
  const current = state.confirmation;
  update({ confirmation: null });
  current?.resolve(accepted);
}
