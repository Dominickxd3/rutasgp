import { Injectable,Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../../../baseDatos/database.service';
import type {
MobileEventBatch,
MobileEventBatchResult,MobileLocationEvent
} from '../tipos/mobile-device.types';

/** Guarda los eventos que envían los celulares: paradas, geocercas y estado de ubicación. */
@Injectable()
export class MobileEventsService {
  private readonly logger = new Logger(MobileEventsService.name);

  constructor(
    private readonly database: DatabaseService,
  ) {}

  /** Guarda de forma idempotente los eventos de paradas y geocercas del celular. */
  async ingestEvents(batch: MobileEventBatch): Promise<MobileEventBatchResult> {
    const pool = await this.database.pool;
    const transaction = new sql.Transaction(pool);
    const processedIds: string[] = [];
    let inserted = 0;
    let duplicates = 0;

    await transaction.begin(sql.ISOLATION_LEVEL.READ_COMMITTED);
    try {
      for (const ev of batch.events) {
        const result = await new sql.Request(transaction)
          .input('id', sql.UniqueIdentifier, ev.id)
          .input('deviceId', sql.VarChar(128), batch.deviceId)
          .input('providerId', sql.Int, batch.providerUnitId)
          .input('plate', sql.VarChar(15), batch.plate)
          .input('type', sql.VarChar(20), ev.type)
          .input('stopType', sql.VarChar(20), ev.stopType)
          .input('gpsDate', sql.DateTime2(3), new Date(ev.timestamp))
          .input('start', sql.DateTime2(3), ev.startTimestamp === null ? null : new Date(ev.startTimestamp))
          .input('end', sql.DateTime2(3), ev.endTimestamp === null ? null : new Date(ev.endTimestamp))
          .input('duration', sql.Int, ev.durationSeconds)
          .input('latitude', sql.Decimal(10, 7), ev.latitude)
          .input('longitude', sql.Decimal(10, 7), ev.longitude)
          .input('routeId', sql.BigInt, ev.routeId)
          .input('routeStopId', sql.BigInt, ev.routeStopId)
          .input('geofenceId', sql.NVarChar(64), ev.geofenceId)
          .input('geofenceType', sql.VarChar(20), ev.geofenceType)
          .input('placeName', sql.NVarChar(150), ev.placeName)
          .input('offline', sql.Bit, ev.recordedOffline)
          .query<{ inserted: number }>(`
            IF NOT EXISTS (SELECT 1 FROM dbo.GPS_EventosMovil WITH (UPDLOCK, HOLDLOCK) WHERE id_evento = @id)
            BEGIN
              INSERT dbo.GPS_EventosMovil
                (id_evento, device_id, id_unidad_proveedor, placa, tipo, tipo_parada, fecha_gps_utc,
                 inicio_utc, fin_utc, duracion_s, latitud, longitud, id_ruta, id_parada_ruta,
                 id_geocerca, tipo_geocerca, nombre_lugar, registrado_sin_senal)
              VALUES
                (@id, @deviceId, @providerId, @plate, @type, @stopType, @gpsDate,
                 @start, @end, @duration, @latitude, @longitude, @routeId, @routeStopId,
                 @geofenceId, @geofenceType, @placeName, @offline);
              SELECT 1 AS inserted;
            END
            ELSE SELECT 0 AS inserted;
          `);
        processedIds.push(ev.id);
        if (Number(result.recordset[0]?.inserted) === 1) inserted += 1;
        else duplicates += 1;
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    }

    await pool.request()
      .input('deviceId', sql.VarChar(128), batch.deviceId)
      .query('UPDATE dbo.GPS_DispositivosMoviles SET ultimo_contacto_utc = sysutcdatetime() WHERE device_id = @deviceId;')
      .catch(() => undefined);
    this.logger.log(`Móvil ${batch.deviceId}: ${inserted} eventos nuevos, ${duplicates} repetidos.`);
    return { processedIds, inserted, duplicates };
  }

  async ingestLocationStates(events: MobileLocationEvent[]): Promise<{ processedIds: string[] }> {
    const pool = await this.database.pool;
    const processedIds: string[] = [];
    for (const event of events) {
      await pool.request()
        .input('device', sql.VarChar(128), event.deviceId)
        .input('id', sql.UniqueIdentifier, event.id)
        .input('state', sql.VarChar(32), event.state)
        .input('plate', sql.VarChar(15), event.plate)
        .input('observed', sql.DateTime2(3), new Date(event.timestamp))
        .query(`
          INSERT dbo.GPS_EstadosUbicacionMovil (device_id, evento_id, estado, placa, observado_utc)
          SELECT @device, @id, @state, @plate, @observed
          WHERE NOT EXISTS (
            SELECT 1 FROM dbo.GPS_EstadosUbicacionMovil WITH (UPDLOCK, HOLDLOCK)
            WHERE device_id = @device AND evento_id = @id
          );
        `);
      processedIds.push(event.id);
    }
    return { processedIds };
  }
}
