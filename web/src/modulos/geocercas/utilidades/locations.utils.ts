import { polygonAreaMeters } from '../../../utilidades/geo';
import { DEFAULT_MAP_STYLES, type MapStyleCategory, type MapStyles } from '../configuracion/map-styles.config';
import type { Geofence, GeofenceRecord } from '../tipos/geofence.types';
import type { DirectoryResponse, LocationKind, LocationRow } from '../tipos/location.types';
import type { PlantGeofenceDto } from '../servicios/plant-geofences.service';
import { geofenceContains } from './geofence-overlap';
import { unitsBySede } from './units-by-area';
import { customColor, locationCategory } from './location-category';

export type LocationTab = 'todas' | LocationKind;
export type LocationStatusFilter = 'todas' | 'activas' | 'inactivas';
export type LocationCategoryFilter = 'todas' | MapStyleCategory;

export interface LocationFilters {
  tab: LocationTab;
  query: string;
  status: LocationStatusFilter;
  /** Clasificación (Estilos del mapa); la comparten la tabla y la leyenda del mapa. */
  category?: LocationCategoryFilter;
  shape: 'todas' | 'circle' | 'polygon';
}

interface UnitPoint { placa: string; latitud: number; longitud: number; velocidad?: number }

export function geofenceAreaM2(geometry: Geofence): number {
  return geometry.shape === 'circle' ? Math.PI * geometry.radius ** 2 : polygonAreaMeters(geometry.vertices);
}

const isTruck = (unit: UnitPoint): boolean => !unit.placa.toUpperCase().startsWith('CEL-');

function inside(geometry: Geofence, units: UnitPoint[]): string[] {
  return units
    .filter(isTruck)
    .filter((unit) => geofenceContains(geometry, { latitude: unit.latitud, longitude: unit.longitud }))
    .map((unit) => unit.placa)
    .sort();
}

/**
 * Une en una sola lista las geocercas de planta, las del servidor (activas y
 * desactivadas) y las zonas que solo existen en este navegador.
 */
export function buildLocations(
  records: GeofenceRecord[],
  directory: DirectoryResponse | null,
  units: UnitPoint[],
  /** Geocercas de sede del servidor (activas e inactivas); null = no se pudieron leer y no se editan. */
  plants: PlantGeofenceDto[] | null = null,
  /** Colores por categoría (Estilos del mapa). */
  styles: MapStyles = DEFAULT_MAP_STYLES,
): LocationRow[] {
  const rows: LocationRow[] = [];
  const serverIds = new Set(directory?.locations.map((location) => location.id) ?? []);
  const current = new Map(records.map((record) => [record.id, record]));

  type Base = Omit<LocationRow, 'areaM2' | 'vehiclesInside' | 'platesInside' | 'color' | 'colorOverride' | 'category'
    | 'classification' | 'erpClassification' | 'customerName' | 'customerAnnulled' | 'otros' | 'address' | 'place'>
    & Partial<Pick<LocationRow, 'classification' | 'erpClassification' | 'customerName' | 'customerAnnulled' | 'otros' | 'address' | 'place'>>
    & { color?: string | null };
  const row = ({ color, ...base }: Base): LocationRow => {
    const plates = base.active ? inside(base.geometry, units) : [];
    const classification = base.classification ?? null;
    const erpClassification = base.erpClassification ?? null;
    const otros = base.otros ?? [];
    const category = locationCategory({ purpose: base.kind, clienteId: base.clienteId, otros, classification, erpClassification });
    const colorOverride = customColor({ color: color ?? undefined, purpose: base.kind });
    return { ...base, customerName: base.customerName ?? null, customerAnnulled: base.customerAnnulled ?? false, otros, address: base.address ?? null, place: base.place ?? null, classification, erpClassification, category, colorOverride, color: colorOverride ?? styles[category],
      areaM2: geofenceAreaM2(base.geometry), vehiclesInside: plates.length, platesInside: plates };
  };

  if (plants) {
    for (const plant of plants) {
      // Lo que se está editando en la web manda (puede no estar guardado todavía)
      const local = plant.active ? current.get(plant.id) : undefined;
      rows.push(row({ id: plant.id, name: local?.name ?? plant.name, kind: 'sede', subtitle: plant.sedeName, clienteId: null,
        active: plant.active, geometry: local?.geometry ?? { shape: 'polygon', vertices: plant.vertices },
        color: local?.color, storage: 'servidor', editable: true, updatedAt: null }));
    }
  } else {
    for (const record of records) {
      if (!record.sedeNombre) continue;
      rows.push(row({ id: record.id, name: record.name, kind: 'sede', subtitle: record.sedeNombre, clienteId: null,
        active: true, geometry: record.geometry, color: record.color,
        storage: 'servidor', editable: false, updatedAt: null }));
    }
  }

  // Hasta aquí solo hay sedes. Un camión estacionado junto a una cuenta en ella, igual que en el mapa
  const bySede = unitsBySede(units.filter(isTruck), rows.filter((sede) => sede.active).map((sede) => sede.geometry));
  for (const sede of rows) {
    sede.platesInside = (bySede.get(sede.geometry) ?? []).map((unit) => unit.placa).sort();
    sede.vehiclesInside = sede.platesInside.length;
  }

  for (const location of directory?.locations ?? []) {
    // Lo que se está editando en la web manda (puede no estar guardado todavía)
    const local = current.get(location.id);
    const kind: LocationKind = local?.purpose === 'zona' || (!local && location.kind === 'zona') ? 'zona' : 'cliente';
    const clienteId = local ? local.clienteId ?? null : location.clienteId;
    const otros = (local ? local.otros : location.otherCustomers) ?? location.otherCustomers ?? [];
    const customer = clienteId ? directory?.customers[String(clienteId)] : undefined;
    rows.push(row({ id: location.id, name: local?.name ?? location.name, kind,
      subtitle: kind === 'zona' ? 'Zona operativa' : otros.length ? `${otros.length + 1} clientes en este lugar` : customer ?? (clienteId ? 'Cliente del ERP' : 'Sin cliente del ERP'),
      clienteId, customerName: customer ?? null, customerAnnulled: location.customerAnnulled, otros, address: (local ? local.address : location.address) ?? null,
      place: (local ? local.place : location.place) ?? null, active: local ? true : location.active, geometry: local?.geometry ?? location.geometry,
      // Si se está editando, manda lo local (también para quitar el color propio)
      color: local ? local.color : location.color,
      classification: local ? local.classification ?? null : location.classification ?? null,
      // Si se cambió el cliente y aún no se recarga, vale la del cliente elegido
      erpClassification: local && local.clienteId !== location.clienteId ? local.erpClassification ?? null
        : location.erpClassification ?? null, storage: 'servidor', editable: true,
      updatedAt: location.updatedAt }));
  }

  for (const record of records) {
    if (record.sedeNombre || serverIds.has(record.id)) continue;
    const kind: LocationKind = record.purpose === 'cliente' ? 'cliente' : 'zona';
    rows.push(row({ id: record.id, name: record.name, kind,
      subtitle: kind === 'zona' ? 'Zona operativa' : record.clienteId ? 'Cliente del ERP' : 'Sin cliente del ERP',
      clienteId: record.clienteId ?? null, otros: record.otros, address: record.address, place: record.place, active: true, geometry: record.geometry,
      color: record.color, classification: record.classification ?? null, erpClassification: record.erpClassification ?? null,
      storage: 'navegador', editable: true, updatedAt: null }));
  }

  const order: Record<LocationKind, number> = { sede: 0, cliente: 1, zona: 2 };
  return rows.sort((a, b) => Number(b.active) - Number(a.active) || order[a.kind] - order[b.kind]
    || a.name.localeCompare(b.name, 'es'));
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function filterLocations(rows: LocationRow[], filters: LocationFilters): LocationRow[] {
  const query = normalize(filters.query.trim());
  return rows.filter((row) =>
    (filters.tab === 'todas' || row.kind === filters.tab)
    && (filters.status === 'todas' || (filters.status === 'activas') === row.active)
    && (!filters.category || filters.category === 'todas' || row.category === filters.category)
    && (filters.shape === 'todas' || row.geometry.shape === filters.shape)
    && (!query || normalize(`${row.name} ${row.subtitle} ${row.customerName ?? ''} ${row.otros.map((item) => item.name).join(' ')} ${row.clienteId ?? ''} ${row.platesInside.join(' ')}`).includes(query)));
}

export function locationCounts(rows: LocationRow[]) {
  const active = rows.filter((row) => row.active);
  return {
    total: active.length,
    sede: active.filter((row) => row.kind === 'sede').length,
    cliente: active.filter((row) => row.kind === 'cliente').length,
    zona: active.filter((row) => row.kind === 'zona').length,
    inactive: rows.length - active.length,
    /** Camiones distintos dentro de alguna geocerca de planta. */
    inPlant: new Set(active.filter((row) => row.kind === 'sede').flatMap((row) => row.platesInside)).size,
  };
}

export const KIND_LABEL: Record<LocationKind, string> = { sede: 'Sede', cliente: 'Cliente', zona: 'Zona' };

export function formatDwell(seconds: number): string {
  if (seconds < 60) return 'De paso';
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Ubicaciones activas por categoría (leyenda del mapa y filtro de clasificación). */
export function categoryCounts(rows: LocationRow[]): Record<MapStyleCategory, number> {
  const counts: Record<MapStyleCategory, number> = { principal: 0, directo: 0, tercero: 0, sede: 0, zona: 0, sin_clasificar: 0 };
  for (const row of rows) if (row.active) counts[row.category] += 1;
  return counts;
}
