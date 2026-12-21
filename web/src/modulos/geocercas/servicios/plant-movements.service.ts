import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { PlantMovement } from '../tipos/plant-movement.types';

const configuredApiKey = import.meta.env.VITE_API_KEY?.trim();

export async function fetchPlantMovements(from: Date, to: Date, signal: AbortSignal): Promise<PlantMovement[]> {
  const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  const response = await fetch(`${API_BASE_URL}/geofences/plant-movements?${params}`, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json', ...(configuredApiKey ? { 'x-api-key': configuredApiKey } : {}) },
  });
  if (!response.ok) throw new Error(`No se pudieron leer las salidas de planta (HTTP ${response.status}).`);
  return (await response.json()) as PlantMovement[];
}
