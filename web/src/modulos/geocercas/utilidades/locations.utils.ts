import { polygonAreaMeters } from '../../../utilidades/geo';
import { GEOFENCE_COLORS } from '../configuracion/geofence.config';
import type { Geofence, GeofenceRecord } from '../tipos/geofence.types';
import type { DirectoryResponse, LocationKind, LocationRow } from '../tipos/location.types';
import { geofenceContains } from './geofence-overlap';

export type LocationTab = 'todas' | LocationKind;
export type LocationStatusFilter = 'todas' | 'activas' | 'inactivas';

export interface LocationFilters {
  tab: LocationTab;
  query: string;
  status: LocationStatusFilter;
  shape: 'todas' | 'circle' | 'polygon';
}

interface UnitPoint { placa: string; latitud: number; longitud: number }

export function geofenceAreaM2(geometry: Geofence): number {
  return geometry.shape === 'circle' ? Math.PI * geometry.radius ** 2 : polygonAreaMeters(geometry.vertices);
}

function inside(geometry: Geofence, units: UnitPoint[]): string[] {
  return units
    .filter((unit) => !unit.placa.toUpperCase().startsWith('CEL-'))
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
): LocationRow[] {
  const rows: LocationRow[] = [];
  const serverIds = new Set(directory?.locations.map((location) => location.id) ?? []);
  const current = new Map(records.map((record) => [record.id, record]));

  const row = (base: Omit<LocationRow, 'areaM2' | 'vehiclesInside' | 'platesInside'>): LocationRow => {
    const plates = base.active ? inside(base.geometry, units) : [];
    return { ...base, areaM2: geofenceAreaM2(base.geometry), vehiclesInside: plates.length, platesInside: plates };
  };

  for (const record of records) {
    if (!record.sedeNombre) continue;
    rows.push(row({ id: record.id, name: record.name, kind: 'sede', subtitle: record.sedeNombre, clienteId: null,
      active: true, geometry: record.geometry, color: record.color ?? GEOFENCE_COLORS.sede,
      storage: 'servidor', editable: false, updatedAt: null }));
  }

  for (const location of directory?.locations ?? []) {
    // Lo que se está editando en la web manda (puede no estar guardado todavía)
    const local = current.get(location.id);
    const kind: LocationKind = local?.purpose === 'zona' || (!local && location.kind === 'zona') ? 'zona' : 'cliente';
    const clienteId = local ? local.clienteId ?? null : location.clienteId;
    const customer = clienteId ? directory?.customers[String(clienteId)] : undefined;
    rows.push(row({ id: location.id, name: local?.name ?? location.name, kind,
      subtitle: kind === 'zona' ? 'Zona operativa' : customer ? `${customer} · ${clienteId}` : clienteId ? `Cliente ERP ${clienteId}` : 'Sin cliente del ERP',
      clienteId, active: local ? true : location.active, geometry: local?.geometry ?? location.geometry,
      color: local?.color ?? location.color ?? GEOFENCE_COLORS[kind], storage: 'servidor', editable: true,
      updatedAt: location.updatedAt }));
  }

  for (const record of records) {
    if (record.sedeNombre || serverIds.has(record.id)) continue;
    const kind: LocationKind = record.purpose === 'cliente' ? 'cliente' : 'zona';
    rows.push(row({ id: record.id, name: record.name, kind,
      subtitle: kind === 'zona' ? 'Zona operativa' : record.clienteId ? `Cliente ERP ${record.clienteId}` : 'Sin cliente del ERP',
      clienteId: record.clienteId ?? null, active: true, geometry: record.geometry,
      color: record.color ?? GEOFENCE_COLORS[kind], storage: 'navegador', editable: true, updatedAt: null }));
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
    && (filters.shape === 'todas' || row.geometry.shape === filters.shape)
    && (!query || normalize(`${row.name} ${row.subtitle} ${row.clienteId ?? ''} ${row.platesInside.join(' ')}`).includes(query)));
}

export function locationCounts(rows: LocationRow[]) {
  const active = rows.filter((row) => row.active);
  return {
    total: rows.length,
    sede: rows.filter((row) => row.kind === 'sede').length,
    cliente: rows.filter((row) => row.kind === 'cliente').length,
    zona: rows.filter((row) => row.kind === 'zona').length,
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
