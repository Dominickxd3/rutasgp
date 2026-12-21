/** Ruta de la petición sin parámetros: Fastify solo entrega la URL completa. */
export function requestPath(url: string): string {
  const query = url.indexOf('?');
  return query === -1 ? url : url.slice(0, query);
}
