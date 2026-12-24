import { BadRequestException } from '@nestjs/common';

const RAZONES = ['BASE', 'CLIENTE_DEL_DESPACHO', 'SIN_DESPACHO', 'TODO_ENTREGADO'] as const;
const RESPUESTAS = ['NO_REQUERIDA', 'PENDIENTE', 'RESPONDIDA', 'SIN_RESPUESTA'] as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxTimestamp = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

export interface MobileStop {
  id: string;
  deviceId: string;
  plate: string;
  providerUnitId: number | null;
  dispatchId: string | null;
  /** La misma hora del evento STOP_START. */
  startTimestamp: number;
  /** null mientras sigue detenido. */
  endTimestamp: number | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  /** Cuándo se pidió el motivo; null si no correspondía pedirlo (ver skipReason). */
  alertTimestamp: number | null;
  skipReason: typeof RAZONES[number] | null;
  foreignClient: string | null;
  responseStatus: typeof RESPUESTAS[number];
  /** Código de la app: TRAFICO_VEHICULAR, FALLA_MECANICA, OTRO. */
  reason: string | null;
  notes: string | null;
  responseTimestamp: number | null;
  /** Último cambio en el celular: una versión más antigua no reemplaza a la guardada. */
  updatedTimestamp: number;
}

function invalido(campo: string): never {
  throw new BadRequestException(`Campo «${campo}» de la parada inválido.`);
}
function numero(row: Record<string, unknown>, campo: string, min: number, max: number): number | null {
  const value = row[campo];
  if (value == null) return null;
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : invalido(campo);
}
function texto(row: Record<string, unknown>, campo: string, limite: number): string | null {
  const value = row[campo];
  if (value == null || value === '') return null;
  return typeof value === 'string' && value.length <= limite ? value : invalido(campo);
}
function hora(row: Record<string, unknown>, campo: string): number | null {
  const value = numero(row, campo, 1, maxTimestamp);
  return value === null || Number.isSafeInteger(value) ? value : invalido(campo);
}
const exigir = <T>(value: T | null, campo: string): T => value ?? invalido(campo);

export function parseStops(body: unknown, deviceId: string): MobileStop[] {
  const batch = (body as { stops?: unknown } | null)?.stops;
  if (!Array.isArray(batch) || batch.length === 0 || batch.length > 50) {
    throw new BadRequestException('El lote debe contener entre 1 y 50 paradas.');
  }
  return batch.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new BadRequestException('Parada inválida.');
    const row = item as Record<string, unknown>;
    if (typeof row.id !== 'string' || !uuid.test(row.id)) invalido('id');
    if (row.deviceId !== deviceId) invalido('deviceId');
    const skipReason = texto(row, 'skipReason', 40);
    const responseStatus = texto(row, 'responseStatus', 20) ?? 'NO_REQUERIDA';
    const reason = texto(row, 'reason', 40);
    if (skipReason !== null && !(RAZONES as readonly string[]).includes(skipReason)) invalido('skipReason');
    if (!(RESPUESTAS as readonly string[]).includes(responseStatus)) invalido('responseStatus');
    if (reason !== null && !/^[A-Z_]+$/.test(reason)) invalido('reason');
    return {
      id: row.id as string, deviceId,
      plate: texto(row, 'plate', 15) ?? '',
      providerUnitId: numero(row, 'providerUnitId', 0, 2_147_483_647),
      dispatchId: texto(row, 'dispatchId', 200),
      startTimestamp: exigir(hora(row, 'startTimestamp'), 'startTimestamp'),
      endTimestamp: hora(row, 'endTimestamp'),
      latitude: exigir(numero(row, 'latitude', -90, 90), 'latitude'),
      longitude: exigir(numero(row, 'longitude', -180, 180), 'longitude'),
      accuracyMeters: numero(row, 'accuracyMeters', 0, Number.MAX_SAFE_INTEGER),
      alertTimestamp: hora(row, 'alertTimestamp'),
      skipReason: skipReason as MobileStop['skipReason'],
      foreignClient: texto(row, 'foreignClient', 300),
      responseStatus: responseStatus as MobileStop['responseStatus'],
      reason,
      notes: texto(row, 'notes', 500),
      responseTimestamp: hora(row, 'responseTimestamp'),
      updatedTimestamp: exigir(hora(row, 'updatedTimestamp'), 'updatedTimestamp'),
    };
  });
}
