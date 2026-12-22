import type { CustomerClassification, MapStyleCategory } from '../configuracion/map-styles.config';
import type { Geofence, Lugar, PlaceCustomer } from './geofence.types';

/** Tipo de ubicación del directorio. */
export type LocationKind = 'sede' | 'cliente' | 'zona';

/** Ubicación tal como la devuelve GET /client-geofences/directory. */
export interface DirectoryLocationDto {
  id: string;
  name: string;
  kind: 'cliente' | 'zona';
  color: string | null;
  clienteId: number | null;
  classification?: CustomerClassification | null;
  erpClassification?: CustomerClassification | null;
  otherCustomers?: PlaceCustomer[];
  customerAnnulled?: boolean;
  address?: string | null;
  place?: Lugar | null;
  geometry: Geofence;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DirectoryResponse {
  locations: DirectoryLocationDto[];
  /** Ya existe la tabla de auditoría (script 029). */
  audit: boolean;
  /** Las zonas operativas se guardan en el servidor (script 029). */
  zones: boolean;
  /** Una geocerca puede tener varios clientes (script 038). */
  shared?: boolean;
  /** Se puede guardar la dirección de cada geocerca (script 040). */
  address?: boolean;
  /** También departamento, provincia y distrito (script 041). */
  place?: boolean;
  /** Nombre en el ERP de cada cliente vinculado. */
  customers: Record<string, string>;
}

/** Fila del directorio: sedes, clientes y zonas juntas. */
export interface LocationRow {
  id: string;
  name: string;
  kind: LocationKind;
  /** Sede, cliente del ERP o texto gris si no hay. */
  subtitle: string;
  clienteId: number | null;
  /** Nombre del cliente principal en el ERP. */
  customerName: string | null;
  customerAnnulled: boolean;
  /** Los demás clientes del mismo lugar. */
  otros: PlaceCustomer[];
  /** Dirección escrita del lugar. */
  address: string | null;
  place: Lugar | null;
  active: boolean;
  geometry: Geofence;
  /** Color en el mapa: el propio o el de su categoría. */
  color: string;
  /** Color propio; null = automático (el de su categoría). */
  colorOverride: string | null;
  /** Categoría de Estilos del mapa (sede, zona o clasificación del cliente). */
  category: MapStyleCategory;
  /** Clasificación manual (cliente sin ERP) y la del ERP (cliente vinculado). */
  classification: CustomerClassification | null;
  erpClassification: CustomerClassification | null;
  areaM2: number;
  /** Camiones dentro ahora (posición actual de la flota). */
  vehiclesInside: number;
  platesInside: string[];
  /** Dónde está guardada: el servidor la comparten todos; el navegador, solo este equipo. */
  storage: 'servidor' | 'navegador';
  /** Se puede editar desde la web (las de sede, solo si se leyeron del servidor). */
  editable: boolean;
  updatedAt: string | null;
}

export interface ZoneVisit {
  vehicleId: number;
  plate: string;
  entry: string;
  exit: string;
  dwellSeconds: number;
  readings: number;
  open: boolean;
}

export interface AuditEntry {
  action: 'CREAR' | 'MODIFICAR' | 'ACTIVAR' | 'DESACTIVAR' | 'IMPORTAR';
  user: string | null;
  date: string;
  before: unknown;
  after: unknown;
}

/** Fila leída de un CSV antes de importarla. */
export interface ImportRow {
  line: number;
  name: string;
  latitude: number;
  longitude: number;
  radius: number;
  clienteId: number | null;
}
