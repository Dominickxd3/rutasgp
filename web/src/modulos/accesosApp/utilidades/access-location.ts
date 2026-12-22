import type { AccessEvent } from '../servicios/access.service';

/** Contorno (longitud, latitud) de un círculo de `meters` alrededor del punto. */
export function accuracyRing(latitude: number, longitude: number, meters: number): Array<[number, number]> {
  const dLat = meters / 111_320;
  const dLng = dLat / Math.cos((latitude * Math.PI) / 180);
  return Array.from({ length: 49 }, (_, i) => {
    const angle = ((i % 48) / 48) * 2 * Math.PI;
    return [longitude + dLng * Math.cos(angle), latitude + dLat * Math.sin(angle)];
  });
}

const distance = (meters: number) => (meters < 1_000 ? `${meters} m` : `${(meters / 1_000).toFixed(1)} km`);

/** Eventos que hace la persona y por eso tienen un lugar. */
export const hasPlace = ({ action }: AccessEvent) => ['SOLICITUD', 'INGRESO', 'INGRESO_RECHAZADO', 'SALIDA'].includes(action);

const motivo = (event: AccessEvent) => event.detail?.split(' · Sin ubicación: ')[1] ?? null;

/** Resumen para la tabla: coordenadas y margen, o por qué no hay. */
export function locationSummary(event: AccessEvent): { title: string; note: string } | null {
  if (!hasPlace(event)) return null;
  const { location } = event;
  if (!location) return { title: 'Sin ubicación', note: motivo(event) ?? (event.origin === 'WEB' ? 'No se compartió' : 'El celular no la envió') };
  return { title: `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`,
    note: location.source === 'GPS_CELULAR' ? 'GPS del celular' : location.accuracyM ? `Margen de ${distance(location.accuracyM)}` : 'Ubicación del navegador' };
}

/** De dónde salió el punto y cuánto puede fallar. */
export function locationText(event: AccessEvent): string {
  const { location } = event;
  if (!location) {
    const why = motivo(event);
    if (why) return `Sin ubicación: ${why}.`;
    if (event.action === 'SALIDA') return 'Sin ubicación: cerró la página sin cerrar sesión, o no compartió su ubicación.';
    return event.origin === 'WEB' ? 'Sin ubicación: la persona no la compartió o el navegador no la pudo obtener.'
      : 'Sin ubicación: el celular no envió su GPS cerca de esa hora.';
  }
  if (location.source === 'NAVEGADOR') {
    return `Ubicación que dio el navegador${location.accuracyM ? `, con un margen de ${distance(location.accuracyM)}` : ''}.`;
  }
  const minutes = Math.round(Math.abs(Date.parse(location.at) - Date.parse(event.at)) / 60_000);
  return `GPS del celular, ${minutes < 1 ? 'en ese momento' : `a ${minutes} min de este evento`}.`;
}
