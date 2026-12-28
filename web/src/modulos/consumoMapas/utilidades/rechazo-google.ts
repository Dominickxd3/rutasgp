/** Por qué Google no aceptó la clave, en palabras que digan qué hacer. `cuerpo` es su respuesta de error. */
export function motivoDelRechazo(estado: number, cuerpo: string, direccion: string): string {
  if (/API_KEY_INVALID|API key not valid|API_KEY_EXPIRED/i.test(cuerpo)) return 'Google no reconoce esa clave. Cópiala completa y vuelve a intentar.';
  if (/REFERRER_BLOCKED|referer/i.test(cuerpo)) return `La clave no permite este portal. En Google Cloud agrega ${direccion} a sus sitios web autorizados.`;
  if (/SERVICE_DISABLED|API_KEY_SERVICE_BLOCKED/i.test(cuerpo)) return 'A la clave le falta permiso: activa Places API (New) en Google Cloud.';
  if (estado === 429 || /RESOURCE_EXHAUSTED/.test(cuerpo)) return 'Esa clave ya agotó su cuota de hoy. Cámbiala cuando se renueve.';
  if (/BILLING/i.test(cuerpo)) return 'El proyecto de esa clave no tiene activa la facturación en Google Cloud.';
  return 'Google no aceptó la clave. Revisa sus permisos en Google Cloud.';
}
export const rechazoDelMapa = (direccion: string): string => `Google no dejó abrir el mapa con esa clave. En Google Cloud activa Maps JavaScript API y autoriza ${direccion}.`;
