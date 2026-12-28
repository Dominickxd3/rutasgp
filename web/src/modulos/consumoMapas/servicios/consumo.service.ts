import { apiFetch } from '../../../compartido/api/api-fetch';
import type { ServicioMapa } from '../../../compartido/mapas/consumo';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';

export type Consumption = {
  ready: boolean; renewsAt: string;
  services: { service: ServicioMapa; today: number; rejectedToday: number; month: number; freeMonth: number }[];
  days: { date: string; total: number; rejected: number; services: Partial<Record<ServicioMapa, number>> }[];
  key: { endsWith: string | null; lastChange: { endsWith: string; by: string; at: string } | null };
};

async function pedir(path: string, init?: RequestInit): Promise<Response> {
  const response = await apiFetch(`${API_BASE_URL}/maps/consumption${path}`, { cache: 'no-store', ...init })
    .catch((error: unknown) => { if (init?.signal?.aborted) throw error; throw new Error('No hay conexión con el servidor.'); });
  if (response.ok) return response;
  const body = await response.json().catch(() => null) as { message?: unknown } | null;
  throw new Error(typeof body?.message === 'string' ? body.message : 'No se pudo consultar el consumo de mapas.');
}

export const fetchConsumption = async (signal: AbortSignal): Promise<Consumption> => (await pedir('', { signal })).json();
export const saveKey = async (key: string): Promise<void> => {
  await pedir('/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
};
