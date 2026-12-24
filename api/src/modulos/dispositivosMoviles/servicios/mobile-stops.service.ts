import { Injectable } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { leerRango } from '../../checklist/utilidades/consulta';
import type { MobileStop } from '../validaciones/mobile-stops.validation';

const MAXIMO = 1_000;
const fecha = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** Paradas de más de 10 minutos. El celular envía la misma parada otra vez cuando se responde o termina. */
@Injectable()
export class MobileStopsService {
  constructor(private readonly database: DatabaseService) {}

  async ingest(stops: MobileStop[], username: string): Promise<{ processedIds: string[] }> {
    const pool = await this.database.pool;
    const processedIds: string[] = [];
    for (const stop of stops) {
      await pool.request()
        .input('deviceId', sql.VarChar(128), stop.deviceId)
        .input('id', sql.UniqueIdentifier, stop.id)
        .input('start', sql.DateTime2(3), new Date(stop.startTimestamp))
        .input('updated', sql.BigInt, stop.updatedTimestamp)
        .input('username', sql.NVarChar(128), username)
        .input('payload', sql.NVarChar(sql.MAX), JSON.stringify(stop))
        .query(`
          SET XACT_ABORT ON;
          BEGIN TRANSACTION;
          UPDATE dbo.GPS_ParadasMoviles WITH (UPDLOCK, HOLDLOCK)
          SET datos_json = CASE WHEN actualizada_ms <= @updated THEN @payload ELSE datos_json END,
            actualizada_ms = CASE WHEN actualizada_ms <= @updated THEN @updated ELSE actualizada_ms END
          WHERE device_id = @deviceId AND parada_id = @id;
          IF @@ROWCOUNT = 0
            INSERT dbo.GPS_ParadasMoviles (device_id, parada_id, inicio_utc, actualizada_ms, usuario_sync, datos_json)
            VALUES (@deviceId, @id, @start, @updated, @username, @payload);
          COMMIT;
        `);
      processedIds.push(stop.id);
    }
    return { processedIds };
  }

  /** Paradas que empezaron en esas jornadas (hora de Lima), de la más reciente a la más antigua. */
  async list(from: unknown, to: unknown) {
    const { desde, hasta } = leerRango(from, to);
    const { recordset } = await (await this.database.pool).request()
      .input('from', sql.DateTime2(3), new Date(`${desde}T05:00:00Z`))
      .input('to', sql.DateTime2(3), new Date(Date.parse(`${hasta}T05:00:00Z`) + 86_400_000))
      .query<{ datos: string; usuario: string }>(`
        SELECT TOP (${MAXIMO + 1}) datos_json AS datos, usuario_sync AS usuario
        FROM dbo.GPS_ParadasMoviles
        WHERE inicio_utc >= @from AND inicio_utc < @to
        ORDER BY inicio_utc DESC;
      `);
    return {
      truncated: recordset.length > MAXIMO,
      stops: recordset.slice(0, MAXIMO).map(({ datos, usuario }) => {
        const s = JSON.parse(datos) as MobileStop;
        return {
          id: s.id.toLowerCase(), deviceId: s.deviceId, plate: s.plate, account: usuario, dispatchId: s.dispatchId,
          startedAt: fecha(s.startTimestamp), endedAt: fecha(s.endTimestamp),
          durationSeconds: s.endTimestamp === null ? null : Math.max(0, Math.round((s.endTimestamp - s.startTimestamp) / 1000)),
          position: { latitude: s.latitude, longitude: s.longitude, accuracyMeters: s.accuracyMeters },
          alertedAt: fecha(s.alertTimestamp), skipReason: s.skipReason, foreignClient: s.foreignClient,
          responseStatus: s.responseStatus, reason: s.reason, notes: s.notes, respondedAt: fecha(s.responseTimestamp),
        };
      }),
    };
  }
}
