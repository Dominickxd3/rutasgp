import type { AuditEntry, DirectoryResponse, ImportRow, ZoneVisit } from '../tipos/location.types';
import { request } from './client-geofences.service';

export function fetchLocationsDirectory(): Promise<DirectoryResponse> {
  return request<DirectoryResponse>('/client-geofences/directory');
}

export function fetchLocationActivity(id: string, date: string, signal?: AbortSignal): Promise<{ day: string; visits: ZoneVisit[] }> {
  return request(`/client-geofences/${encodeURIComponent(id)}/activity?date=${date}`, { signal });
}

export function fetchLocationAudit(id: string, signal?: AbortSignal): Promise<{ available: boolean; entries: AuditEntry[] }> {
  return request(`/client-geofences/${encodeURIComponent(id)}/audit`, { signal });
}

/** Todas o ninguna: si una fila falla, la API no guarda nada. Sin color: el de su categoría. */
export function importLocations(rows: ImportRow[], kind: 'cliente' | 'zona', color: string | null = null): Promise<{ created: number }> {
  return request('/client-geofences/import', {
    method: 'POST',
    body: JSON.stringify({
      rows: rows.map((row) => ({
        name: row.name, kind, color, clienteId: kind === 'cliente' ? row.clienteId : null,
        geometry: { shape: 'circle', latitude: row.latitude, longitude: row.longitude, radius: row.radius },
      })),
    }),
  });
}
