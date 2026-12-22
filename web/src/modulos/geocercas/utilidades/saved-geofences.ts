import type { GeofenceRecord } from '../tipos/geofence.types';

export interface GeofenceDraft {
  id: string;
  /** Versión guardada antes de editar; null = ubicación nueva; undefined = aún no llega (recién activada). */
  original: GeofenceRecord | null | undefined;
}

/**
 * Lista sin los cambios del borrador: es la que se escribe en el navegador. Si se cierra
 * la pestaña a medio editar, el borrador se pierde en lugar de subirse solo al volver.
 */
export function savedGeofences(geofences: GeofenceRecord[], draft: GeofenceDraft | null): GeofenceRecord[] {
  if (!draft || draft.original === undefined) return geofences;
  const { id, original } = draft;
  return original === null
    ? geofences.filter((item) => item.id !== id)
    : geofences.map((item) => (item.id === id ? original : item));
}
