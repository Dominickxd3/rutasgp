import { apiFetch } from '../../../compartido/api/api-fetch';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { FleetAlertKind } from '../utilidades/fleet-alerts';
import type { StoredAlert } from '../utilidades/notification-history';

/** Novedades guardadas en el servidor entre dos instantes (máximo 3 días). */
export async function fetchNotifications(from: number, to: number): Promise<StoredAlert[]> {
  const params = new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });
  const response = await apiFetch(`${API_BASE_URL}/notifications?${params}`, {
    cache: 'no-store', headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`No se pudo leer el historial de notificaciones (HTTP ${response.status}).`);
  const rows = (await response.json()) as Array<{
    id: string; kind: FleetAlertKind; unitId: string; plate: string; sede: string | null; at: string;
    checklist?: StoredAlert['checklist']; order?: StoredAlert['order']; phone?: StoredAlert['phone'];
  }>;
  return rows.map((row) => ({ ...row, at: Date.parse(row.at) }));
}
