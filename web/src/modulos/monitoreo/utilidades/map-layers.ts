/** Capas del mapa (menú «Capas»). Cada módulo guarda las suyas por separado. */
export type MapLayerId =
  | 'sedes' | 'clientes' | 'zonas' | 'perimetros'
  | 'vehiculos' | 'otrosVehiculos' | 'celulares' | 'recorridos' | 'paradas'
  | 'nombres';

export type MapModule = 'envivo' | 'recorridos' | 'historial' | 'geocercas' | 'otros';

export type MapLayers = Record<MapLayerId, boolean>;

export interface MapLayerInfo {
  id: MapLayerId;
  label: string;
  icon: string;
  group: 'Ubicaciones' | 'Monitoreo' | 'Apariencia';
}

export const MAP_LAYERS: MapLayerInfo[] = [
  { id: 'sedes', label: 'Sedes', icon: 'pi pi-building', group: 'Ubicaciones' },
  { id: 'clientes', label: 'Clientes', icon: 'pi pi-user', group: 'Ubicaciones' },
  { id: 'zonas', label: 'Zonas operativas', icon: 'pi pi-flag', group: 'Ubicaciones' },
  { id: 'perimetros', label: 'Perímetros', icon: 'pi pi-stop', group: 'Ubicaciones' },
  { id: 'vehiculos', label: 'Vehículos GPS', icon: 'pi pi-truck', group: 'Monitoreo' },
  { id: 'otrosVehiculos', label: 'Otros vehículos', icon: 'pi pi-clone', group: 'Monitoreo' },
  { id: 'celulares', label: 'Celulares', icon: 'pi pi-mobile', group: 'Monitoreo' },
  { id: 'recorridos', label: 'Recorridos', icon: 'pi pi-directions', group: 'Monitoreo' },
  { id: 'paradas', label: 'Paradas', icon: 'pi pi-stop-circle', group: 'Monitoreo' },
  { id: 'nombres', label: 'Nombres de ubicaciones', icon: 'pi pi-tag', group: 'Apariencia' },
];

/** null = la capa no existe en ese módulo (no se ofrece y queda apagada). */
type Defaults = Record<MapLayerId, boolean | null>;

const BASE: Defaults = {
  sedes: true, clientes: true, zonas: true, perimetros: true,
  vehiculos: true, otrosVehiculos: null, celulares: false, recorridos: true, paradas: true,
  nombres: false,
};

/**
 * Capas visibles por defecto en cada módulo. En Geocercas los camiones se ocultan
 * (la ocupación va en el marcador de cada sede) y no hay celulares ni recorridos.
 */
export const MAP_LAYER_DEFAULTS: Record<MapModule, Defaults> = {
  envivo: { ...BASE },
  // En Rutas y recorridos el celular elegido en la lista se compara con su camión
  recorridos: { ...BASE, otrosVehiculos: false, celulares: true },
  historial: { ...BASE, otrosVehiculos: false, celulares: null },
  geocercas: { ...BASE, vehiculos: false, celulares: null, recorridos: null, paradas: null },
  otros: { ...BASE },
};

export function mapModuleFromPath(pathname: string): MapModule {
  if (pathname.startsWith('/monitoreo/flota')) return 'envivo';
  if (pathname.startsWith('/monitoreo/recorridos')) return 'recorridos';
  if (pathname.startsWith('/monitoreo/historial')) return 'historial';
  if (pathname.startsWith('/monitoreo/geocercas')) return 'geocercas';
  return 'otros';
}

export function availableLayers(module: MapModule): MapLayerInfo[] {
  return MAP_LAYERS.filter((layer) => MAP_LAYER_DEFAULTS[module][layer.id] !== null);
}

/** Preferencias guardadas encima de los valores por defecto; una capa que no existe queda apagada. */
export function resolveLayers(module: MapModule, saved: Partial<Record<MapLayerId, unknown>> | null | undefined): MapLayers {
  const defaults = MAP_LAYER_DEFAULTS[module];
  const result = {} as MapLayers;
  for (const { id } of MAP_LAYERS) {
    const base = defaults[id];
    const value = saved?.[id];
    result[id] = base === null ? false : typeof value === 'boolean' ? value : base;
  }
  return result;
}

export function countVisible(module: MapModule, layers: MapLayers): number {
  return availableLayers(module).filter((layer) => layers[layer.id]).length;
}
