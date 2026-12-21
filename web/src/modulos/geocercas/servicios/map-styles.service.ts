import type { MapStyleCategory, MapStyles } from '../configuracion/map-styles.config';
import { request } from './client-geofences.service';

export interface MapStylesResponse {
  styles: MapStyles;
  /** El servidor ya tiene la tabla del script 030: los cambios valen para todos. */
  stored: boolean;
}

export function fetchMapStyles(): Promise<MapStylesResponse> {
  return request<MapStylesResponse>('/map-styles');
}

export function saveMapStyle(category: MapStyleCategory, color: string): Promise<MapStylesResponse> {
  return request<MapStylesResponse>(`/map-styles/${category}`, { method: 'PUT', body: JSON.stringify({ color }) });
}
