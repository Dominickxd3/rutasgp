import type { FleetUnit } from '../tipos/fleet.types';
import type { GeofenceRecord } from '../../geocercas/tipos/geofence.types';
import { geofenceContains } from '../../geocercas/utilidades/geofence-overlap';
import { sedeOf } from '../../geocercas/utilidades/units-by-area';

export type UnitPlaceKind = 'sede' | 'cliente' | 'zona' | 'fuera';

export interface UnitPlace {
  kind: UnitPlaceKind;
  /** Nombre de la sede, cliente o zona donde está el vehículo. */
  name: string | null;
}

const OUTSIDE: UnitPlace = { kind: 'fuera', name: null };
// Si una ubicación queda dentro de otra, manda la sede, luego el cliente
const PRIORITY: Record<Exclude<UnitPlaceKind, 'fuera'>, number> = { sede: 0, cliente: 1, zona: 2 };

/** Tipo de ubicación; las geocercas antiguas sin tipo eran de planta (sede). */
export function placeKind(record: Pick<GeofenceRecord, 'sedeNombre' | 'purpose'>): Exclude<UnitPlaceKind, 'fuera'> {
  if (record.sedeNombre || !record.purpose || record.purpose === 'sede') return 'sede';
  return record.purpose === 'cliente' ? 'cliente' : 'zona';
}

/** Dónde está cada vehículo ahora: en sede, en un cliente, en una zona o fuera de sede. */
export function locateUnits(
  units: Array<Pick<FleetUnit, 'idUnidad' | 'latitud' | 'longitud'> & Partial<Pick<FleetUnit, 'velocidad'>>>,
  records: Array<Pick<GeofenceRecord, 'name' | 'geometry' | 'sedeNombre' | 'purpose'>>,
): Map<string, UnitPlace> {
  const places = records
    .map((record) => ({ record, kind: placeKind(record) }))
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]);
  const sedes = places.filter(({ kind }) => kind === 'sede');
  return new Map(units.map((unit) => {
    // Misma regla que el algoritmo de planta: estacionado junto a la sede cuenta como en sede
    const area = sedeOf(unit, sedes.map(({ record }) => record.geometry));
    const sede = area && sedes.find(({ record }) => record.geometry === area);
    if (sede) return [unit.idUnidad, { kind: 'sede', name: sede.record.name }];
    const point = { latitude: unit.latitud, longitude: unit.longitud };
    const hit = places.find(({ record }) => geofenceContains(record.geometry, point));
    return [unit.idUnidad, hit ? { kind: hit.kind, name: hit.record.name } : OUTSIDE];
  }));
}

/** Texto corto para la lista: «En sede», «En cliente», «Fuera de sede». */
export function placeLabel(place: UnitPlace | undefined): string {
  switch (place?.kind) {
    case 'sede': return 'En sede';
    case 'cliente': return 'En cliente';
    case 'zona': return 'En zona operativa';
    default: return 'Fuera de sede';
  }
}

/** Texto completo para la ficha: «Canto bello 177», «Cliente · Juan…», «Fuera de sede». */
export function placeDetail(place: UnitPlace | undefined): string {
  if (!place || place.kind === 'fuera' || !place.name) return placeLabel(place);
  return place.kind === 'sede' ? place.name : `${placeLabel(place)} · ${place.name}`;
}
