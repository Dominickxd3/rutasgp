import type { NotificationKind } from '../tipos/notification.types';

/** Camión que acompañó un celular desde una fecha; `hasta` null = sigue con él. */
export interface Asignacion { plate: string; desde: number; hasta: number | null }

/** Camión que llevaba el celular en ese momento, para no cambiar el historial si luego se reasigna. */
export const placaEn = (asignaciones: Asignacion[], momento: number): string | null =>
  asignaciones.find(({ desde, hasta }) => desde <= momento && (hasta === null || momento < hasta))?.plate ?? null;

/** Avisos que manda la app sobre su propio estado. */
export const AVISO_DE_ESTADO: Partial<Record<string, NotificationKind>> = {
  UBICACION_DESACTIVADA: 'celular-gps-apagado',
  PERMISO_UBICACION_FALTANTE: 'celular-sin-permiso',
  APAGADO_REPORTADO: 'celular-apagado',
  UBICACION_ACTIVADA: 'celular-ubicacion',
};

/** Minutos detenido fuera de la sede y de los clientes para avisar (los mismos con que la app pregunta el motivo). */
export const PARADA_LARGA_MS = 10 * 60_000;

/** Hora del aviso de una parada, o null si aún no llega a los 10 minutos o terminó antes. `fin` null = sigue detenido. */
export function avisoDeParada(inicio: number, fin: number | null, ahora: number): number | null {
  const at = inicio + PARADA_LARGA_MS;
  return at <= ahora && (fin === null || fin >= at) ? at : null;
}

/** El reloj del celular puede ir adelantado: un hecho no ocurre después de recibirse. */
export const horaReal = (observado: Date, recibido: Date): Date => (observado > recibido ? recibido : observado);
