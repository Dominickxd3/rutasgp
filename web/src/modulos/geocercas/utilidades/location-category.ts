import type { CustomerClassification, MapStyleCategory, MapStyles } from '../configuracion/map-styles.config';
import type { GeofenceRecord } from '../tipos/geofence.types';
import { clasificacionComun } from './clientes-lugar';

const HEX = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

type Classifiable = Pick<GeofenceRecord, 'sedeNombre' | 'purpose' | 'clienteId' | 'otros' | 'classification' | 'erpClassification'>;

/**
 * Clasificación vigente de un cliente: la del ERP si está vinculado (no se duplica);
 * la manual solo si no tiene vínculo.
 */
export function effectiveClassification(record: Classifiable): CustomerClassification | null {
  if (record.clienteId) return clasificacionComun(record.erpClassification ?? null, record.otros);
  return record.classification ?? null;
}

/** Categoría de Estilos del mapa a la que pertenece la ubicación. */
export function locationCategory(record: Classifiable): MapStyleCategory {
  if (record.sedeNombre || record.purpose === 'sede') return 'sede';
  if (record.purpose === 'zona') return 'zona';
  return effectiveClassification(record) ?? 'sin_clasificar';
}

/**
 * Colores fijos de antes de Estilos del mapa. Se guardaban siempre al crear la
 * ubicación, así que cuentan como «automático» (sin modificar los datos guardados).
 */
const LEGACY_DEFAULTS: Record<string, string> = { cliente: '#8b5cf6', zona: '#0d9488', sede: '#2563eb' };

/** Color propio de la ubicación; null = automático (el de su categoría). */
export function customColor(record: Classifiable & Pick<GeofenceRecord, 'color'>): string | null {
  if (!isHexColor(record.color)) return null;
  const purpose = record.sedeNombre ? 'sede' : record.purpose ?? 'sede';
  return record.color.toLowerCase() === LEGACY_DEFAULTS[purpose] ? null : record.color;
}

/** Color en el mapa: el propio si se personalizó; si no, el de su categoría. */
export function resolveColor(record: Classifiable & Pick<GeofenceRecord, 'color'>, styles: MapStyles): string {
  return customColor(record) ?? styles[locationCategory(record)];
}
