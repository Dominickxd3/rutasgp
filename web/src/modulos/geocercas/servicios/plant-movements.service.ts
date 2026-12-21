import { apiFetch } from '../../../compartido/api/api-fetch';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { PlantMovement } from '../tipos/plant-movement.types';

export async function fetchPlantMovements(from: Date, to: Date, signal: AbortSignal): Promise<PlantMovement[]> {
  const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  const response = await apiFetch(`${API_BASE_URL}/geofences/plant-movements?${params}`, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`No se pudieron leer las salidas de planta (HTTP ${response.status}).`);
  return (await response.json()) as PlantMovement[];
}
