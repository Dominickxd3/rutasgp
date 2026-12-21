/** Mensaje claro para el usuario según el error que devuelve Google Places. */
export function placeErrorText(error: unknown): string {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (/OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|quota|429/i.test(text)) {
    return 'Se alcanzó la cuota de búsquedas de Google por hoy. Busca por cliente o ubica el punto en el mapa.';
  }
  if (/REQUEST_DENIED|PERMISSION_DENIED|ApiNotActivated|not authorized|403/i.test(text)) {
    return 'La clave de Google no tiene habilitado Places API (New). Busca por cliente o ubica el punto en el mapa.';
  }
  return 'No se pudo buscar en Google en este momento. Intenta de nuevo o ubica el punto en el mapa.';
}
