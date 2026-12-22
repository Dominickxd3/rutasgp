import type { GeofenceRecord } from '../tipos/geofence.types';

interface Recarga {
  actuales: GeofenceRecord[];
  servidor: GeofenceRecord[];
  /** Se están editando o guardando aquí: se conserva la versión de esta pantalla. */
  retenidas: ReadonlySet<string>;
  /** Ya estaban en el servidor antes de recargar. */
  conocidas: ReadonlySet<string>;
  /** Todas las del servidor, también las anuladas. */
  registradas: ReadonlySet<string>;
  esDelServidor: (record: GeofenceRecord) => boolean;
}

/**
 * Junta lo que hay en pantalla con lo que trae el servidor. Una que estaba y ya no viene la anuló
 * otra persona: se quita (volver a guardarla la reactivaría).
 */
export function mezclarGeocercas({ actuales, servidor, retenidas, conocidas, registradas, esDelServidor }: Recarga): GeofenceRecord[] {
  const porId = new Map(actuales.map((record) => [record.id, record]));
  const enServidor = new Set(servidor.map((record) => record.id));
  const resto = actuales.filter((record) => !enServidor.has(record.id));
  return [
    ...resto.filter((record) => !esDelServidor(record)),
    ...servidor.map((record) => (retenidas.has(record.id) ? porId.get(record.id) ?? record : record)),
    ...resto.filter((record) => esDelServidor(record)
      && (retenidas.has(record.id) || (!conocidas.has(record.id) && !registradas.has(record.id)))),
  ];
}
