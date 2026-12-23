import { BadRequestException, Injectable } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { EvidenciasEntregaService } from './evidencias-entrega.service';

export interface MobileDelivery {
  id: string;
  deviceId: string;
  dispatchId: string;
  destinationId: string;
  confirmedTimestamp: number;
  result: string;
  clientId: string | null;
  plate: string;
  providerUnitId: number | null;
  receiverName: string | null;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  gpsTimestamp: number | null;
  locationStatus: string;
  lastKnown: GpsReference | null;
  lastSent: GpsReference | null;
}

interface GpsReference {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  gpsTimestamp: number;
  ageSeconds: number;
}

const outcomes = new Set(['COMPLETA', 'PARCIAL', 'RECHAZADA', 'NO_REALIZADA']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxTimestamp = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

function requiredText(value: unknown, limit: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) {
    throw new BadRequestException('Campo de texto de la entrega inválido.');
  }
  return value;
}

function optionalText(value: unknown, limit: number): string | null {
  if (value == null) return null;
  if (typeof value !== 'string' || value.length > limit) {
    throw new BadRequestException('Campo de texto de la entrega inválido.');
  }
  return value;
}

function optionalNumber(value: unknown, min: number, max: number): number | null {
  if (value == null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new BadRequestException('Campo numérico de la entrega inválido.');
  }
  return value;
}

function gpsReference(value: unknown): GpsReference | null {
  if (value == null) return null;
  if (typeof value !== 'object') throw new BadRequestException('Referencia GPS inválida.');
  const row = value as Record<string, unknown>;
  const latitude = optionalNumber(row.latitude, -90, 90);
  const longitude = optionalNumber(row.longitude, -180, 180);
  const accuracyMeters = optionalNumber(row.accuracyMeters, 0, Number.MAX_SAFE_INTEGER);
  const gpsTimestamp = optionalNumber(row.gpsTimestamp, 1, maxTimestamp);
  const ageSeconds = optionalNumber(row.ageSeconds, 0, Number.MAX_SAFE_INTEGER);
  if (latitude === null || longitude === null || accuracyMeters === null || gpsTimestamp === null || ageSeconds === null) {
    throw new BadRequestException('Referencia GPS incompleta.');
  }
  return { latitude, longitude, accuracyMeters, gpsTimestamp, ageSeconds };
}

export function parseDeliveries(body: unknown, deviceId: string): MobileDelivery[] {
  const batch = (body as { deliveries?: unknown } | null)?.deliveries;
  if (!Array.isArray(batch) || batch.length === 0 || batch.length > 50) {
    throw new BadRequestException('El lote debe contener entre 1 y 50 entregas.');
  }
  return batch.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new BadRequestException('Entrega inválida.');
    const row = item as Record<string, unknown>;
    const id = requiredText(row.id, 36);
    const result = requiredText(row.result, 20);
    const confirmedTimestamp = optionalNumber(row.confirmedTimestamp, 1, maxTimestamp);
    if (!uuid.test(id) || row.deviceId !== deviceId || !outcomes.has(result)
        || confirmedTimestamp === null || !Number.isSafeInteger(confirmedTimestamp)) {
      throw new BadRequestException('Identificador, celular, fecha o resultado de la entrega inválido.');
    }
    const gpsTimestamp = optionalNumber(row.gpsTimestamp, 1, maxTimestamp);
    const lastKnown = gpsReference(row.lastKnown);
    return {
      id, deviceId, result, confirmedTimestamp,
      dispatchId: requiredText(row.dispatchId, 200),
      destinationId: requiredText(row.destinationId, 200),
      clientId: optionalText(row.clientId, 200),
      plate: optionalText(row.plate, 15) ?? '',
      providerUnitId: optionalNumber(row.providerUnitId, 0, 2_147_483_647),
      receiverName: optionalText(row.receiverName, 120),
      notes: optionalText(row.notes, 500),
      latitude: optionalNumber(row.latitude, -90, 90),
      longitude: optionalNumber(row.longitude, -180, 180),
      accuracyMeters: optionalNumber(row.accuracyMeters, 0, Number.MAX_SAFE_INTEGER),
      gpsTimestamp,
      locationStatus: gpsTimestamp !== null ? 'RECENT' : lastKnown ? 'LAST_KNOWN' : 'NO_POSITION',
      lastKnown,
      lastSent: gpsReference(row.lastSent),
    };
  });
}

@Injectable()
export class MobileDeliveriesService {
  constructor(private readonly database: DatabaseService, private readonly evidencias: EvidenciasEntregaService) {}

  async ingest(deliveries: MobileDelivery[], username: string): Promise<{ processedIds: string[] }> {
    const pool = await this.database.pool;
    const processedIds = [];
    for (const delivery of deliveries) {
      await pool.request()
        .input('deviceId', sql.VarChar(128), delivery.deviceId)
        .input('id', sql.UniqueIdentifier, delivery.id)
        .input('dispatchId', sql.NVarChar(200), delivery.dispatchId)
        .input('destinationId', sql.NVarChar(200), delivery.destinationId)
        .input('confirmedAt', sql.DateTime2(3), new Date(delivery.confirmedTimestamp))
        .input('username', sql.NVarChar(128), username)
        .input('payload', sql.NVarChar(sql.MAX), JSON.stringify(delivery))
        .query(`
          INSERT dbo.GPS_EntregasMoviles
            (device_id, entrega_id, despacho_id, destino_id, confirmada_utc, usuario_sync, datos_json)
          SELECT @deviceId, @id, @dispatchId, @destinationId, @confirmedAt, @username, @payload
          WHERE NOT EXISTS (
            SELECT 1 FROM dbo.GPS_EntregasMoviles WITH (UPDLOCK, HOLDLOCK)
            WHERE device_id = @deviceId AND entrega_id = @id
          );
        `);
      await this.evidencias.porCopiar(delivery.id);
      processedIds.push(delivery.id);
    }
    return { processedIds };
  }
}
