import type { LatLng } from '../../../utilidades/geo';
import type { GeofenceRecord } from '../tipos/geofence.types';
import { restoreCircle } from '../utilidades/shape-mode';
import { request } from './client-geofences.service';

/** Geocerca de sede tal como la devuelve GET /geofences/manage (activas e inactivas). */
export interface PlantGeofenceDto {
  id: string;
  sedeId: number;
  sedeName: string;
  name: string;
  active: boolean;
  vertices: LatLng[];
  createdAt: string;
}

export function fetchPlantGeofences(): Promise<PlantGeofenceDto[]> {
  return request<PlantGeofenceDto[]>('/geofences/manage');
}

/**
 * Guarda nombre y forma de una geocerca de sede en dbo.GPS_Geocercas (queda en la
 * auditoría). Un círculo se guarda como polígono de 48 lados: el algoritmo de planta
 * solo evalúa polígonos.
 */
export function savePlantGeofence(record: GeofenceRecord): Promise<PlantGeofenceDto> {
  return request<PlantGeofenceDto>(`/geofences/manage/${encodeURIComponent(record.id)}`, {
    method: 'PUT',
    body: JSON.stringify({ name: record.name, sedeId: record.sedeId, geometry: record.geometry }),
  });
}

/** Activa o desactiva (nunca borra). La API no deja desactivar la última geocerca activa de una sede. */
export function setPlantGeofenceActive(id: string, active: boolean): Promise<PlantGeofenceDto> {
  return request<PlantGeofenceDto>(`/geofences/manage/${encodeURIComponent(id)}/active`, {
    method: 'PUT',
    body: JSON.stringify({ active }),
  });
}

export function toPlantRecord(dto: PlantGeofenceDto): GeofenceRecord {
  return {
    id: dto.id,
    name: dto.name,
    sedeNombre: dto.sedeName,
    sedeId: dto.sedeId,
    purpose: 'sede',
    // Las sedes usan el color de «Sede operativa» (Estilos del mapa, compartido por todos)
    geometry: restoreCircle(dto.vertices),
  };
}

/** Lo que se envía al servidor; si cambia, hay que volver a guardarla. */
export function plantRecordKey(record: GeofenceRecord): string {
  return JSON.stringify([record.name, record.sedeId ?? null, record.geometry]);
}
