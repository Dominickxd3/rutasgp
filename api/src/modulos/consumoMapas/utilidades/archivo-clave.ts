/** Solo letras, números, punto, guion y guion bajo: así entra en el archivo sin poder cerrar la comilla. */
export const FORMATO_CLAVE = /^[A-Za-z0-9_.-]{30,120}$/;

/** El mismo archivo que escribe el bloque de publicación; el navegador lo carga antes que la web. */
export function escribirArchivo(clave: string): string {
  if (!FORMATO_CLAVE.test(clave)) throw new Error('Clave inválida.');
  return `window.__GP_MAPA__ = { googleMapsKey: '${clave}' };`;
}

export const leerArchivo = (texto: string): string | null => /googleMapsKey\s*:\s*['"]([^'"]+)['"]/.exec(texto)?.[1] ?? null;
