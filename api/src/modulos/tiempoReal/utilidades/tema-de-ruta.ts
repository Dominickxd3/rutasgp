import type { TemaCambio } from '../tipos/cambio.types';

/** Geocercas y sedes no están aquí: sus controladores publican el cambio con su detalle. */
const RUTAS: ReadonlyArray<[RegExp, TemaCambio]> = [
  [/^\/api\/map-styles\//, 'estilos'],
  [/^\/api\/(acceso\/(login|google|salir|ubicacion)|mobile\/auth\/(login|google)|mobile\/(google-accounts|account-links))(\/|$)/, 'accesos'],
  [/^\/api\/mobile\/devices\//, 'celulares'],
  [/^\/api\/mobile\/checklist\/(inspecciones|fotos|supervision\/conformidad)$/, 'checklist'],
  [/^\/api\/orders\/(dispatch|order-links|schedule|transfers)\//, 'pedidos'],
  [/^\/api\/mobile\/transfers\//, 'pedidos'],
];

/** Tema que cambia al escribir en esa ruta; null = no hay que avisar a nadie. */
export function temaDeRuta(method: string, path: string): TemaCambio | null {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;
  return RUTAS.find(([ruta]) => ruta.test(path))?.[1] ?? null;
}

/** Identificador que envía cada pestaña; cualquier otra cosa se ignora. */
export const leerPestana = (value: unknown): string | null =>
  (typeof value === 'string' && /^[\w-]{8,64}$/.test(value) ? value : null);
