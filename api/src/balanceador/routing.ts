/**
 * Rutas que dependen de datos en memoria y deben ir siempre a la copia principal:
 * ingreso y posiciones de celulares, consumo de Google Maps y la flota en vivo
 * (una sola copia consulta al proveedor GPS), los cambios en vivo entre
 * personas y las geocercas de clientes, que siguen su estado en el ERP.
 */
const PRIMARY_PREFIXES = ['/api/mobile', '/api/maps', '/api/fleet', '/api/cambios', '/api/client-geofences'];

/** Las escrituras van a la principal; las consultas se reparten entre todas las copias. */
export function needsPrimary(method: string, url: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') return true;
  let path = url.split('?', 1)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    return true;
  }
  return PRIMARY_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}
