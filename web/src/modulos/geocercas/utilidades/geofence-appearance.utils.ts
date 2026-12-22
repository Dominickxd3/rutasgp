import { DEFAULT_MAP_STYLES, type MapStyles } from '../configuracion/map-styles.config';
import type { GeofenceAppearance, GeofenceRecord } from '../tipos/geofence.types';
import { isHexColor, resolveColor } from './location-category';

export function validGeofenceColor(value: unknown): value is string {
  return isHexColor(value);
}

/**
 * Nombre, tipo y color con que se dibuja una geocerca. El color es el propio si
 * se personalizó; si no, el de su categoría en Estilos del mapa.
 */
export function geofenceAppearance(record?: GeofenceRecord | null, styles: MapStyles = DEFAULT_MAP_STYLES,
): GeofenceAppearance & { color: string } {
  const purpose = record?.sedeNombre ? 'sede' : record?.purpose ?? 'zona';
  // Las geocercas antiguas sin tipo eran de planta: conservan el color de sede
  const source = record?.purpose || record?.sedeNombre ? record : { ...record, purpose: 'sede' as const };
  return { name: record?.name ?? '', purpose, color: resolveColor(source ?? {}, styles),
    ...(purpose === 'cliente' ? { clienteId: record?.clienteId ?? null, otros: record?.otros, classification: record?.classification ?? null } : {}) };
}
