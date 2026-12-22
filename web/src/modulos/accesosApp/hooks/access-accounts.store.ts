import { useEffect, useSyncExternalStore } from 'react';

import { fetchGoogleAccounts, type GoogleAccount } from '../servicios/access.service';

const REFRESH_MS = 30_000;

/** Una sola lista para el contador del menú y la pantalla de accesos. */
let state: { accounts: GoogleAccount[]; loading: boolean; loaded: boolean; error: string | null } = {
  accounts: [], loading: false, loaded: false, error: null,
};
const listeners = new Set<() => void>();

function update(change: Partial<typeof state>): void {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

export function useAccessAccounts() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => state);
}

export const pendingAccess = (accounts: GoogleAccount[]) =>
  accounts.filter((account) => account.status === 'PENDIENTE').length;

export async function loadAccounts(): Promise<void> {
  update({ loading: true });
  try {
    update({ accounts: await fetchGoogleAccounts(), loading: false, loaded: true, error: null });
  } catch (error) {
    update({ loading: false, error: error instanceof Error ? error.message : 'No se pudieron cargar las cuentas.' });
  }
}

export function replaceAccount(account: GoogleAccount): void {
  update({ accounts: state.accounts.map((item) => (item.id === account.id ? account : item)) });
}

/** Solo para administradores: a los demás el servidor les niega esta lista. */
export function useAccessPolling(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) { update({ accounts: [], loaded: false, error: null }); return; }
    void loadAccounts();
    const timer = window.setInterval(() => { if (!document.hidden) void loadAccounts(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [enabled]);
}
