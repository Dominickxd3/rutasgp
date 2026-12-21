/** Categorías de Estilos del mapa (las mismas de la API, módulo estilosMapa). */
export const MAP_STYLE_CATEGORIES = ['principal', 'directo', 'tercero', 'sede', 'zona', 'sin_clasificar'] as const;

export type MapStyleCategory = (typeof MAP_STYLE_CATEGORIES)[number];

/** Clasificación de un cliente: del ERP (tipo de cliente) o manual si no está vinculado. */
export type CustomerClassification = 'principal' | 'directo' | 'tercero';

export type MapStyles = Record<MapStyleCategory, string>;

export const DEFAULT_MAP_STYLES: MapStyles = {
  principal: '#9333EA',
  directo: '#16A34A',
  tercero: '#EA580C',
  sede: '#2563EB',
  zona: '#0D9488',
  sin_clasificar: '#64748B',
};

export const CATEGORY_LABEL: Record<MapStyleCategory, string> = {
  principal: 'Cliente principal',
  directo: 'Cliente directo',
  tercero: 'Cliente tercero',
  sede: 'Sede operativa',
  zona: 'Zona operativa',
  sin_clasificar: 'Cliente sin clasificar',
};

/** Etiqueta corta (leyenda y filtros). */
export const CATEGORY_SHORT: Record<MapStyleCategory, string> = {
  principal: 'Principal',
  directo: 'Directo',
  tercero: 'Tercero',
  sede: 'Sedes',
  zona: 'Zonas',
  sin_clasificar: 'Sin clasificar',
};

export const CLASSIFICATION_LABEL: Record<CustomerClassification, string> = {
  principal: 'Principal',
  directo: 'Directo',
  tercero: 'Tercero',
};

/** Sede con edificio, clientes con persona, zonas con cuadrícula (PrimeIcons). */
export const CATEGORY_ICON: Record<MapStyleCategory, string> = {
  principal: 'pi pi-user',
  directo: 'pi pi-user',
  tercero: 'pi pi-user',
  sin_clasificar: 'pi pi-user',
  sede: 'pi pi-building',
  zona: 'pi pi-th-large',
};

/** Paleta rápida del selector de color (además del campo HEX). */
export const STYLE_PALETTE = [
  '#2563EB', '#0891B2', '#16A34A', '#65A30D', '#CA8A04', '#EA580C',
  '#DC2626', '#DB2777', '#9333EA', '#64748B', '#1F2937', '#0D9488',
];
