import { apiFetch } from '../../../compartido/api/api-fetch';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { MapProvider, MapProviderId } from '../tipos/map-provider.types';

const mapsUrl = new URL(`${API_BASE_URL}/maps`, window.location.origin).href;

const googleType = (provider: MapProviderId) => (provider === 'google-satellite' ? 'satellite' : 'roadmap');

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await apiFetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

export const fetchMapProviders = (signal?: AbortSignal) => getJson<MapProvider[]>(`${mapsUrl}/providers`, signal);

export const googleTilesUrl = (provider: MapProviderId) => `${mapsUrl}/google/${googleType(provider)}/tiles/{z}/{x}/{y}`;

export async function fetchGoogleAttribution(
  provider: MapProviderId,
  view: { zoom: number; north: number; south: number; east: number; west: number },
  signal?: AbortSignal,
): Promise<string> {
  const query = new URLSearchParams(Object.entries(view).map(([key, value]) => [key, String(value)]));
  return (await getJson<{ copyright: string }>(`${mapsUrl}/google/${googleType(provider)}/attribution?${query}`, signal)).copyright;
}
