import { apiFetch } from '../../../compartido/api/api-fetch';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { CustomerClassification } from '../configuracion/map-styles.config';
import type { Geofence, GeofenceRecord, Lugar, PlaceCustomer } from '../tipos/geofence.types';

export interface ClientGeofenceDto {
  id: string;
  name: string;
  kind?: 'cliente' | 'zona';
  /** null = color automático (el de su categoría). */
  color: string | null;
  clienteId: number | null;
  /** Manual (cliente sin ERP); null sin el script 030 o sin elegir. */
  classification?: CustomerClassification | null;
  /** Del ERP (tipo de cliente) para el cliente vinculado. */
  erpClassification?: CustomerClassification | null;
  otherCustomers?: PlaceCustomer[];
  address?: string | null;
  place?: Lugar | null;
  geometry: Geofence;
  updatedAt: string;
}

export interface ErpCustomer {
  id: number;
  name: string;
  /** Clasificación del ERP (tipo de cliente); null si no tiene. */
  classification?: CustomerClassification | null;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(`${API_BASE_URL}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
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
  return request<ClientGeofenceDto[]>('/client-geofences?kind=all');
}

export function saveClientGeofence(record: GeofenceRecord): Promise<void> {
  return request<void>(`/client-geofences/${encodeURIComponent(record.id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: record.name,
      kind: record.purpose === 'zona' ? 'zona' : 'cliente',
      color: record.color ?? null,
      clienteId: record.clienteId ?? null,
      // Sin valor, el servidor conserva los que tenga
      otherCustomerIds: record.otros?.map((customer) => customer.id),
      classification: record.purpose === 'zona' ? null : record.classification ?? null,
      geometry: record.geometry,
      address: record.address,
      place: record.place,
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
    purpose: dto.kind === 'zona' ? 'zona' : 'cliente',
    clienteId: dto.clienteId,
    otros: dto.otherCustomers,
    address: dto.address ?? null,
    place: dto.place ?? null,
    classification: dto.classification ?? null,
    erpClassification: dto.erpClassification ?? null,
    geometry: dto.geometry,
  };
}

/**
 * Se guarda en el servidor: los clientes y, con el script 029 aplicado, también las
 * zonas operativas. Las sedes vienen del servidor y no se editan desde la web.
 */
export function isClientRecord(record: GeofenceRecord, zonesOnServer = false): boolean {
  if (record.sedeNombre) return false;
  return record.purpose === 'cliente' || (zonesOnServer && record.purpose !== 'sede');
}

/** Lo que se envía al servidor; si cambia, hay que volver a guardarla. */
export function clientRecordKey(record: GeofenceRecord): string {
  return JSON.stringify([record.name, record.purpose ?? null, record.color ?? null, record.clienteId ?? null,
    record.classification ?? null, record.geometry, (record.otros ?? []).map((customer) => customer.id), record.address ?? null,
    record.place ? [record.place.departamento, record.place.provincia, record.place.distrito] : null]);
}

export interface CustomerPlace extends Lugar { direccion: string | null }

/** Direcciones del cliente en el ERP; la primera es la principal. */
export function fetchCustomerPlaces(id: number, signal?: AbortSignal): Promise<CustomerPlace[]> {
  return request<CustomerPlace[]>(`/client-geofences/customers/${id}/addresses`, { signal });
}
