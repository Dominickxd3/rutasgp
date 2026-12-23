/** Hasta esta edad, la última copia se entrega sin esperar al proveedor GPS. */
export const MAX_EDAD_MS = 30_000;

/**
 * El proveedor a veces tarda 10 s. Si la última copia es reciente, o el último intento ya
 * falló (la copia va marcada como atrasada), se entrega de una vez y se actualiza por detrás.
 * Una copia vieja y sin marcar no: se espera, para no mostrar posiciones antiguas como actuales.
 */
export function sirveSinEsperar(copia: { fetchedAt: number; stale: boolean }, ahora: number): boolean {
  return copia.stale || ahora - copia.fetchedAt <= MAX_EDAD_MS;
}
