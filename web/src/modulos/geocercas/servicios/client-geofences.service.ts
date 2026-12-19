import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { Geofence, GeofenceRecord } from '../tipos/geofence.types';

const configuredApiKey = import.meta.env.VITE_API_KEY?.trim();

export interface ClientGeofenceDto {
  id: string;
  name: string;
  color: string | null;
  clienteId: number | null;
  geometry: Geofence;
  updatedAt: string;
}

export interface ErpCustomer {
  id: number;
  name: string;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(configuredApiKey ? { 'x-api-key': configuredApiKey } : {}),
      },
    });
  } catch {
    throw new Error('No se pudo conectar con la API.');
  }
  if (!response.ok) {
    let detail: string | null = null;
    try {
      const body = (await response.json()) as { message?: unknown };
      detail = typeof body.message === 'string' ? body.message : null;
    } catch {
      detail = null;
    }
    throw new Error(detail ?? `La API respondió con HTTP ${response.status}.`);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export function fetchClientGeofences(): Promise<ClientGeofenceDto[]> {
  return request<ClientGeofenceDto[]>('/client-geofences');
}

export function saveClientGeofence(record: GeofenceRecord): Promise<void> {
  return request<void>(`/client-geofences/${encodeURIComponent(record.id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: record.name,
      color: record.color ?? null,
      clienteId: record.clienteId ?? null,
      geometry: record.geometry,
    }),
  });
}

export function deleteClientGeofence(id: string): Promise<void> {
  return request<void>(`/client-geofences/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function searchErpCustomers(query: string, signal?: AbortSignal): Promise<ErpCustomer[]> {
  return request<ErpCustomer[]>(`/client-geofences/customers?q=${encodeURIComponent(query)}`, { signal });
}

export function toClientRecord(dto: ClientGeofenceDto): GeofenceRecord {
  return {
    id: dto.id,
    name: dto.name,
    color: dto.color ?? undefined,
    purpose: 'cliente',
    clienteId: dto.clienteId,
    geometry: dto.geometry,
  };
}

/** Una geocerca de cliente se guarda en el servidor; sedes y otras zonas siguen en el navegador. */
export function isClientRecord(record: GeofenceRecord): boolean {
  return record.purpose === 'cliente' && !record.sedeNombre;
}

/** Lo que se envía al servidor; si cambia, hay que volver a guardarla. */
export function clientRecordKey(record: GeofenceRecord): string {
  return JSON.stringify([record.name, record.color ?? null, record.clienteId ?? null, record.geometry]);
}
