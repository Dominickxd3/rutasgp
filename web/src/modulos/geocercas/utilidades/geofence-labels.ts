import { averagePoint, type LatLng } from '../../../utilidades/geo';
import { CATEGORY_ICON, CATEGORY_LABEL, DEFAULT_MAP_STYLES, type MapStyleCategory, type MapStyles } from '../configuracion/map-styles.config';
import type { Geofence, GeofenceRecord } from '../tipos/geofence.types';
import { geofenceAppearance } from './geofence-appearance.utils';
import { locationCategory } from './location-category';

/**
 * Marcador de cada geocerca en el mapa de la pantalla de ubicaciones (sin números):
 * edificio para sedes, persona para clientes. El nombre solo aparece al seleccionarlo.
 */
export interface GeofenceMapLabel {
  id: string;
  name: string;
  /** Color de la geocerca (el mismo de su figura): propio o de su categoría. */
  color: string;
  category: MapStyleCategory;
  /** Clase de PrimeIcons del marcador. */
  icon: string;
  /** Texto bajo el nombre (categoría). */
  detail: string;
  position: LatLng;
  /** Geocerca a la que pertenece el marcador. */
  area: Geofence;
  selected: boolean;
  /** Sedes: camiones dentro ahora (contador del marcador). null = no se muestra. */
  count: number | null;
  /** Mostrar el nombre aunque no esté elegida (capa «Nombres de ubicaciones»). */
  named: boolean;
}

/**
 * Centro de área del polígono (fórmula del área con signo en grados, válida para
 * geocercas de pocos km). Si el área es casi 0, el promedio de los vértices.
 */
export function geofenceLabelPoint(geometry: Geofence): LatLng {
  if (geometry.shape === 'circle') return { latitude: geometry.latitude, longitude: geometry.longitude };
  const vertices = geometry.vertices;
  // Se calcula respecto del primer vértice: con lat/lon absolutas (≈ -12, -77) los
  // productos se cancelan entre sí y el centro se desvía cientos de metros
  const origin = vertices[0];
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let index = 0; index < vertices.length; index += 1) {
    const a = vertices[index];
    const b = vertices[(index + 1) % vertices.length];
    const ax = a.longitude - origin.longitude;
    const ay = a.latitude - origin.latitude;
    const bx = b.longitude - origin.longitude;
    const by = b.latitude - origin.latitude;
    const cross = ax * by - bx * ay;
    area += cross;
    cx += (ax + bx) * cross;
    cy += (ay + by) * cross;
  }
  if (Math.abs(area) < 1e-14) return averagePoint(vertices) ?? origin;
  return { longitude: origin.longitude + cx / (3 * area), latitude: origin.latitude + cy / (3 * area) };
}

export function buildGeofenceLabels(
  records: GeofenceRecord[], selectedId: string | null, styles: MapStyles = DEFAULT_MAP_STYLES,
  options: { counts?: Map<string, number>; named?: boolean } = {},
): GeofenceMapLabel[] {
  return records.map((record) => {
    const category = record.purpose || record.sedeNombre ? locationCategory(record) : 'sede';
    const count = category === 'sede' ? options.counts?.get(record.id) ?? null : null;
    return {
    id: record.id,
    name: record.name || 'Geocerca',
    color: geofenceAppearance(record, styles).color,
    category,
    icon: CATEGORY_ICON[category],
    detail: count !== null ? `${count} ${count === 1 ? 'vehículo' : 'vehículos'} en sede` : CATEGORY_LABEL[category],
    count,
    named: options.named ?? false,
    position: geofenceLabelPoint(record.geometry),
    area: record.geometry,
    selected: record.id === selectedId,
    };
  });
}
