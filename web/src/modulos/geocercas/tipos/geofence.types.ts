import type { LatLng } from '../../../utilidades/geo';
import type { CustomerClassification } from '../configuracion/map-styles.config';

export type GeofenceShape = 'circle' | 'polygon';
export type GeofencePurpose = 'cliente' | 'sede' | 'zona';
/** Otro cliente del ERP en el mismo lugar (un mercado). */
export interface PlaceCustomer {
  id: number;
  name: string;
  classification: CustomerClassification | null;
  /** Anulado en el ERP. */
  annulled?: boolean;
}
/** Dónde queda la geocerca. */
export interface Lugar { departamento: string | null; provincia: string | null; distrito: string | null }

export interface GeofenceAppearance {
  /** color null = automático (el de su categoría en Estilos del mapa). */
  name: string; purpose: GeofencePurpose; color: string | null;
  /** Clasificación manual (solo clientes sin vínculo al ERP). */
  classification?: CustomerClassification | null;
  /** Clasificación del ERP del cliente elegido (solo lectura; se muestra mientras no se recarga). */
  erpClassification?: CustomerClassification | null;
  /** Cliente de ERP_Clientes vinculado (solo zonas de tipo cliente). */
  clienteId?: number | null;
  /** Los demás clientes del mismo lugar. */
  otros?: PlaceCustomer[];
  /** Dirección escrita del lugar. */
  address?: string | null;
  place?: Lugar | null;
}

export interface CircleGeofence {
  shape: 'circle';
  latitude: number;
  longitude: number;
  radius: number;
}

export interface PolygonGeofence {
  shape: 'polygon';
  /** Vértices en orden; el último se conecta con el primero. */
  vertices: LatLng[];
}

export type Geofence = CircleGeofence | PolygonGeofence;

export interface GeofenceRecord {
  id: string;
  name: string;
  geometry: Geofence;
  sedeNombre?: string;
  /** Sede de dbo.GPS_Sedes (geocercas de sede cargadas del servidor; sin él no se pueden guardar). */
  sedeId?: number;
  purpose?: GeofencePurpose;
  color?: string;
  /** Cliente de ERP_Clientes (geocercas de cliente, guardadas en el servidor). */
  clienteId?: number | null;
  /** Los demás clientes del mismo lugar (un mercado). */
  otros?: PlaceCustomer[];
  /** Dirección escrita del lugar. */
  address?: string | null;
  place?: Lugar | null;
  /** Clasificación manual (cliente sin ERP). */
  classification?: CustomerClassification | null;
  /** Clasificación del ERP del cliente vinculado (solo lectura). */
  erpClassification?: CustomerClassification | null;
}

