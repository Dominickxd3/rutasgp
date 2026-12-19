import { Injectable,Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../../../baseDatos/database.service';
import { GeofencesService } from '../../geocercas/servicios/geofences.service';
import type { StoredGeofence } from '../../geocercas/tipos/geofence.types';
import { isInsideSede } from '../../geocercas/utilidades/geofence-geometry';
import {
STOP_ALGORITHM_VERSION,
type DetectedGpsStop
} from '../../../comun/gps/stop-detection';
import {
buildTripWindows,
type GeofenceEventInput
} from '../utilidades/trip-consolidation';
import { detectTripStops,resolveTripState,summarizeTripPoints } from '../utilidades/trip-metrics';
import type { PositionPoint } from '../tipos/trip.types';

const STOP_CRITERIA_LABEL =
  'permanencia>=180s; radio<=40m; velocidad<=3km/h; gap_max<=900s';

/** Construye y guarda recorridos y paradas a partir de los eventos de geocerca. */
@Injectable()
export class TripConsolidationService {
  private readonly logger = new Logger(TripConsolidationService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly geofences: GeofencesService,
  ) {}

  /**
   * Consolida los recorridos y paradas de un vehículo en base a sus eventos de SALIDA y ENTRADA.
   * Totalmente idempotente.
   */
  async consolidateVehicle(vehicleId: number): Promise<{
    tripsProcessed: number;
    tripsCreated: number;
    stopsCreated: number;
    stopsUpdated: number;
    stopsDeleted: number;
  }> {
    const pool = await this.database.pool;

    // Los recorridos derivados de una SALIDA descartada dejan de ser válidos.
    // Se eliminan antes de reconstruir para no conservar viajes con origen falso.
    await this.pruneDiscardedTrips(vehicleId);

    const eventsResult = await pool
      .request()
      .input('vehicleId', sql.Int, vehicleId)
      .query<GeofenceEventInput>(`
        SELECT id_evento, id_sede, tipo_evento, fecha_gps_utc, id_posicion
        FROM dbo.GPS_GeocercaEventos
        WHERE id_vehiculo = @vehicleId AND estado <> 'DESCARTADO'
        ORDER BY fecha_gps_utc ASC, id_evento ASC;
      `);

    const windows = buildTripWindows(eventsResult.recordset);
    if (windows.length === 0) {
      return { tripsProcessed: 0, tripsCreated: 0, stopsCreated: 0, stopsUpdated: 0, stopsDeleted: 0 };
    }

    const geofencesBySede = await this.loadGeofencesBySede();
    const now = Date.now();

    let tripsProcessed = 0;
    let tripsCreated = 0;
    let stopsCreated = 0;
    let stopsUpdated = 0;
    let stopsDeleted = 0;

    for (const window of windows) {
      const salidaEvent = window.salida;
      const entradaEvent = window.entrada;
      const isClosed = entradaEvent !== null;
      const fechaInicio = salidaEvent.fecha_gps_utc;
      const fechaFin = entradaEvent?.fecha_gps_utc ?? window.endLimit;

      const posRequest = pool
        .request()
        .input('vId', sql.Int, vehicleId)
        .input('from', sql.DateTime2(3), fechaInicio);

      let queryStr = `
        SELECT id_posicion AS id,
               CONVERT(float, latitud) AS latitude,
               CONVERT(float, longitud) AS longitude,
               CONVERT(float, velocidad_kmh) AS speed,
               estado_motor AS engine,
               orientacion AS heading,
               fecha_gps_utc AS gpsDate
        FROM dbo.GPS_Posiciones
        WHERE id_vehiculo = @vId AND fecha_gps_utc >= @from
      `;

      if (isClosed && fechaFin) {
        posRequest.input('to', sql.DateTime2(3), fechaFin);
        queryStr += ` AND fecha_gps_utc <= @to`;
      } else if (window.endLimit) {
        // La segunda SALIDA marca el fin del primer recorrido, pero su punto
        // ya pertenece al siguiente: se excluye para no compartir evidencia.
        posRequest.input('to', sql.DateTime2(3), window.endLimit);
        queryStr += ` AND fecha_gps_utc < @to`;
      }

      queryStr += ` ORDER BY fecha_gps_utc ASC, id_posicion ASC;`;

      const posResult = await posRequest.query<PositionPoint>(queryStr);
      const points = posResult.recordset;

      if (points.length === 0) continue;

      const lastPt = points[points.length - 1];
      const {
        distanceMeters: observedDistanceMeters,
        gapCount,
        durationSeconds: totalDurationSec,
        coveragePct,
      } = summarizeTripPoints(points);

      const stops = detectTripStops(points, 40, 180);
      const totalStopDuration = stops.reduce((sum, s) => sum + s.durationSeconds, 0);

      const estadoRecorrido = resolveTripState({
        isClosed,
        endReason: window.endReason,
        gapCount,
        lastObservedAt: lastPt.gpsDate,
        now,
      });

      const tripUpsert = await pool
        .request()
        .input('vId', sql.Int, vehicleId)
        .input('sedeId', sql.Int, salidaEvent.id_sede)
        .input('fechaInicio', sql.DateTime2(3), fechaInicio)
        .input('fechaFin', sql.DateTime2(3), fechaFin)
        .input('posInicio', sql.BigInt, salidaEvent.id_posicion)
        .input('posFin', sql.BigInt, isClosed ? entradaEvent!.id_posicion : lastPt.id)
        .input('distancia', sql.Decimal(14, 2), observedDistanceMeters)
        .input('puntos', sql.Int, points.length)
        .input('gaps', sql.Int, gapCount)
        .input('cobertura', sql.Decimal(5, 2), coveragePct)
        .input('duracion', sql.Int, totalDurationSec)
        .input('cantParadas', sql.Int, stops.length)
        .input('durParadas', sql.Int, totalStopDuration)
        .input('evtSalida', sql.BigInt, salidaEvent.id_evento)
        .input('evtRetorno', sql.BigInt, entradaEvent?.id_evento ?? null)
        .input('estado', sql.VarChar(20), estadoRecorrido)
        .input('versionAlg', sql.VarChar(20), STOP_ALGORITHM_VERSION)
        .query<{ id_recorrido: number; inserted: number }>(`
          DECLARE @recId bigint;
          DECLARE @inserted bit = 0;
          SELECT @recId = id_recorrido FROM dbo.GPS_Recorridos WITH (UPDLOCK, HOLDLOCK)
          WHERE id_vehiculo = @vId AND fecha_inicio_utc = @fechaInicio;

          IF @recId IS NULL
          BEGIN
            INSERT INTO dbo.GPS_Recorridos (
              id_vehiculo, id_sede, fecha_inicio_utc, fecha_fin_utc,
              id_posicion_inicio, id_posicion_fin, distancia_observada_m,
              cantidad_puntos, cantidad_intervalos_sin_datos, cobertura_gps_pct,
              duracion_segundos, cantidad_paradas, duracion_paradas_seg,
              id_evento_salida, id_evento_retorno, estado, version_algoritmo
            )
            VALUES (
              @vId, @sedeId, @fechaInicio, @fechaFin,
              @posInicio, @posFin, @distancia,
              @puntos, @gaps, @cobertura,
              @duracion, @cantParadas, @durParadas,
              @evtSalida, @evtRetorno, @estado, @versionAlg
            );
            SET @recId = SCOPE_IDENTITY();
            SET @inserted = 1;
          END
          ELSE
          BEGIN
            UPDATE dbo.GPS_Recorridos
            SET fecha_fin_utc = @fechaFin,
                id_posicion_fin = @posFin,
                distancia_observada_m = @distancia,
                cantidad_puntos = @puntos,
                cantidad_intervalos_sin_datos = @gaps,
                cobertura_gps_pct = @cobertura,
                duracion_segundos = @duracion,
                cantidad_paradas = @cantParadas,
                duracion_paradas_seg = @durParadas,
                id_evento_retorno = @evtRetorno,
                estado = @estado,
                version_algoritmo = @versionAlg,
                fecha_procesamiento_utc = SYSUTCDATETIME()
            WHERE id_recorrido = @recId;
          END;

          SELECT @recId AS id_recorrido, @inserted AS inserted;
        `);

      const tripId = tripUpsert.recordset[0]?.id_recorrido;
      if (!tripId) continue;

      tripsProcessed += 1;
      if (Number(tripUpsert.recordset[0]?.inserted) === 1) tripsCreated += 1;

      const persisted = await this.persistStops({
        tripId: Number(tripId),
        vehicleId,
        tripStart: fechaInicio,
        tripEnd: fechaFin,
        stops,
        geofencesBySede,
      });

      stopsCreated += persisted.created;
      stopsUpdated += persisted.updated;
      stopsDeleted += persisted.deleted;
    }

    // El contador se recalcula desde la evidencia persistida, nunca desde el
    // arreglo en memoria: así no quedan contadores históricos obsoletos.
    await this.reassignStopsToTrips(vehicleId);
    stopsDeleted += await this.removeStopsOutsideTrips(vehicleId);
    await this.refreshTripAggregates(vehicleId);

    return { tripsProcessed, tripsCreated, stopsCreated, stopsUpdated, stopsDeleted };
  }

  /**
   * Consolida todos los recorridos activos e históricos para la flota.
   */
  async consolidateAll(): Promise<{
    totalTrips: number;
    totalStops: number;
    totalTripsCreated: number;
    totalStopsUpdated: number;
    totalStopsDeleted: number;
  }> {
    const pool = await this.database.pool;
    const vehicles = await pool.request().query<{ id_vehiculo: number }>(`
      SELECT DISTINCT id_vehiculo FROM dbo.GPS_GeocercaEventos
      WHERE estado <> 'DESCARTADO';
    `);

    let totalTrips = 0;
    let totalTripsCreated = 0;
    let totalStops = 0;
    let totalStopsUpdated = 0;
    let totalStopsDeleted = 0;

    for (const row of vehicles.recordset) {
      const res = await this.consolidateVehicle(row.id_vehiculo);
      totalTrips += res.tripsProcessed;
      totalTripsCreated += res.tripsCreated;
      totalStops += res.stopsCreated;
      totalStopsUpdated += res.stopsUpdated;
      totalStopsDeleted += res.stopsDeleted;
    }

    this.logger.log(
      `Consolidación completa: ${totalTrips} recorridos procesados (${totalTripsCreated} nuevos), ` +
        `${totalStops} paradas nuevas, ${totalStopsUpdated} actualizadas, ${totalStopsDeleted} obsoletas removidas.`,
    );
    return { totalTrips, totalStops, totalTripsCreated, totalStopsUpdated, totalStopsDeleted };
  }

  private async loadGeofencesBySede(): Promise<Map<number, StoredGeofence[]>> {
    const geofences = await this.geofences.getActiveGeofences();
    const bySede = new Map<number, StoredGeofence[]>();
    for (const geofence of geofences) {
      const list = bySede.get(geofence.idSede) ?? [];
      list.push(geofence);
      bySede.set(geofence.idSede, list);
    }
    return bySede;
  }

  private resolveStopLocation(
    stop: DetectedGpsStop,
    geofencesBySede: Map<number, StoredGeofence[]>,
  ): { locationType: 'SEDE' | 'OTRA' | 'DESCONOCIDA'; idSede: number | null } {
    if (geofencesBySede.size === 0) {
      return { locationType: 'DESCONOCIDA', idSede: null };
    }

    for (const [idSede, geofences] of geofencesBySede) {
      const check = isInsideSede(
        { latitude: stop.latitude, longitude: stop.longitude },
        geofences,
        0,
      );
      if (check.inside) {
        return { locationType: 'SEDE', idSede };
      }
    }

    return { locationType: 'OTRA', idSede: null };
  }

  private async persistStops(input: {
    tripId: number;
    vehicleId: number;
    tripStart: Date;
    tripEnd: Date | null;
    stops: DetectedGpsStop[];
    geofencesBySede: Map<number, StoredGeofence[]>;
  }): Promise<{ created: number; updated: number; deleted: number }> {
    const pool = await this.database.pool;
    let created = 0;
    let updated = 0;

    for (const stop of input.stops) {
      const location = this.resolveStopLocation(stop, input.geofencesBySede);
      const stopUpsert = await pool
        .request()
        .input('recId', sql.BigInt, input.tripId)
        .input('vId', sql.Int, input.vehicleId)
        .input('start', sql.DateTime2(3), stop.startTime)
        .input('end', sql.DateTime2(3), stop.endTime)
        .input('lat', sql.Decimal(10, 7), stop.latitude)
        .input('lon', sql.Decimal(10, 7), stop.longitude)
        .input('durSec', sql.Int, stop.durationSeconds)
        .input('radio', sql.Decimal(10, 2), stop.radiusMeters)
        .input('tipoDet', sql.VarChar(20), stop.detectionType)
        .input('tipoUbic', sql.VarChar(20), location.locationType)
        .input('confianza', sql.VarChar(10), stop.confidence)
        .input('muestras', sql.Int, stop.samples)
        .input('coordsDist', sql.Int, stop.distinctCoordinates)
        .input('tsDist', sql.Int, stop.distinctGpsTimestamps)
        .input('maxGap', sql.Int, stop.maxGapSeconds)
        .input('cobertura', sql.Decimal(5, 2), stop.coverageRatioPct)
        .input('coordsRep', sql.Bit, stop.hasRepeatedCoordinates ? 1 : 0)
        .input('motor', sql.VarChar(20), stop.engineState)
        .input('idSede', sql.Int, location.idSede)
        .input('versionAlg', sql.VarChar(20), stop.algorithmVersion)
        .input('posInicio', sql.BigInt, stop.startPositionId ? Number(stop.startPositionId) : null)
        .input('posFin', sql.BigInt, stop.endPositionId ? Number(stop.endPositionId) : null)
        .input('motivo', sql.VarChar(255), stop.confidenceReason)
        .input('criterio', sql.VarChar(255), STOP_CRITERIA_LABEL)
        .query<{ inserted: number }>(`
          IF NOT EXISTS (
            SELECT 1 FROM dbo.GPS_Paradas WITH (UPDLOCK, HOLDLOCK)
            WHERE id_vehiculo = @vId AND fecha_inicio_utc = @start
          )
          BEGIN
            INSERT INTO dbo.GPS_Paradas (
              id_recorrido, id_vehiculo, fecha_inicio_utc, fecha_fin_utc,
              latitud, longitud, duracion_segundos, radio_observado_m,
              metodo, entrega_confirmada, tipo_deteccion, tipo_ubicacion,
              nivel_confianza, muestras_gps, coordenadas_distintas,
              timestamps_distintos, intervalo_maximo_seg, cobertura_temporal_pct,
              coordenadas_repetidas, estado_motor_dominante, id_sede,
              version_algoritmo, id_posicion_inicio, id_posicion_fin, motivo_confianza,
              criterio_deteccion
            )
            VALUES (
              @recId, @vId, @start, @end,
              @lat, @lon, @durSec, @radio,
              'OBSERVADA', 0, @tipoDet, @tipoUbic,
              @confianza, @muestras, @coordsDist,
              @tsDist, @maxGap, @cobertura,
              @coordsRep, @motor, @idSede,
              @versionAlg, @posInicio, @posFin, @motivo,
              @criterio
            );
            SELECT 1 AS inserted;
          END
          ELSE
          BEGIN
            UPDATE dbo.GPS_Paradas
            SET id_recorrido = @recId,
                fecha_fin_utc = @end,
                duracion_segundos = @durSec,
                radio_observado_m = @radio,
                tipo_deteccion = @tipoDet,
                tipo_ubicacion = @tipoUbic,
                nivel_confianza = @confianza,
                muestras_gps = @muestras,
                coordenadas_distintas = @coordsDist,
                timestamps_distintos = @tsDist,
                intervalo_maximo_seg = @maxGap,
                cobertura_temporal_pct = @cobertura,
                coordenadas_repetidas = @coordsRep,
                estado_motor_dominante = @motor,
                id_sede = @idSede,
                version_algoritmo = @versionAlg,
                id_posicion_inicio = @posInicio,
                id_posicion_fin = @posFin,
                motivo_confianza = @motivo,
                criterio_deteccion = @criterio,
                fecha_procesamiento_utc = SYSUTCDATETIME()
            WHERE id_vehiculo = @vId AND fecha_inicio_utc = @start;
            SELECT 0 AS inserted;
          END;
        `);

      if (Number(stopUpsert.recordset[0]?.inserted) === 1) created += 1;
      else updated += 1;
    }

    // Elimina paradas obsoletas del intervalo: si el detector actual ya no las
    // produce, no deben seguir contando como evidencia del recorrido.
    const deleteRequest = pool
      .request()
      .input('vId', sql.Int, input.vehicleId)
      .input('tripStart', sql.DateTime2(3), input.tripStart);

    let deleteSql = `DELETE FROM dbo.GPS_Paradas
                     WHERE id_vehiculo = @vId AND fecha_inicio_utc >= @tripStart`;

    if (input.tripEnd) {
      deleteRequest.input('tripEnd', sql.DateTime2(3), input.tripEnd);
      deleteSql += ` AND fecha_inicio_utc <= @tripEnd`;
    }

    if (input.stops.length > 0) {
      const placeholders = input.stops.map((stop, index) => {
        deleteRequest.input(`s${index}`, sql.DateTime2(3), stop.startTime);
        return `@s${index}`;
      });
      deleteSql += ` AND fecha_inicio_utc NOT IN (${placeholders.join(', ')})`;
    }

    const deleteResult = await deleteRequest.query(deleteSql);
    const deleted = deleteResult.rowsAffected[0] ?? 0;

    return { created, updated, deleted };
  }

  /**
   * Elimina los recorridos y paradas derivados de eventos de SALIDA que fueron
   * descartados. Son datos derivados: la fuente de verdad es el evento vigente.
   */
  private async pruneDiscardedTrips(vehicleId: number): Promise<void> {
    const pool = await this.database.pool;
    await pool
      .request()
      .input('vId', sql.Int, vehicleId)
      .query(`
        DELETE p
        FROM dbo.GPS_Paradas p
        JOIN dbo.GPS_Recorridos r ON r.id_recorrido = p.id_recorrido
        JOIN dbo.GPS_GeocercaEventos e ON e.id_evento = r.id_evento_salida
        WHERE r.id_vehiculo = @vId AND e.estado = 'DESCARTADO';

        DELETE r
        FROM dbo.GPS_Recorridos r
        JOIN dbo.GPS_GeocercaEventos e ON e.id_evento = r.id_evento_salida
        WHERE r.id_vehiculo = @vId AND e.estado = 'DESCARTADO';
      `);
  }

  /** Si un recorrido ahora termina antes, sus paradas posteriores ya no son paradas en ruta. */
  private async removeStopsOutsideTrips(vehicleId: number): Promise<number> {
    const pool = await this.database.pool;
    const result = await pool.request().input('vId', sql.Int, vehicleId).query(`
      DELETE p
      FROM dbo.GPS_Paradas p
      JOIN dbo.GPS_Recorridos r ON r.id_recorrido = p.id_recorrido
      WHERE p.id_vehiculo = @vId
        AND (p.fecha_inicio_utc < r.fecha_inicio_utc OR p.fecha_inicio_utc > r.fecha_fin_utc);
    `);
    return result.rowsAffected[0] ?? 0;
  }

  /**
   * Reasigna cada parada al recorrido cuyo intervalo la contiene. Para viajes
   * abiertos se toma el recorrido más reciente, igual que en la consolidación.
   */
  private async reassignStopsToTrips(vehicleId: number): Promise<void> {
    const pool = await this.database.pool;
    await pool
      .request()
      .input('vId', sql.Int, vehicleId)
      .query(`
        UPDATE p
        SET id_recorrido = t.id_recorrido
        FROM dbo.GPS_Paradas p
        CROSS APPLY (
          SELECT TOP 1 r.id_recorrido
          FROM dbo.GPS_Recorridos r
          WHERE r.id_vehiculo = p.id_vehiculo
            AND p.fecha_inicio_utc >= r.fecha_inicio_utc
            AND (r.fecha_fin_utc IS NULL OR p.fecha_inicio_utc <= r.fecha_fin_utc)
          ORDER BY r.fecha_inicio_utc DESC
        ) t
        WHERE p.id_vehiculo = @vId
          AND (p.id_recorrido IS NULL OR p.id_recorrido <> t.id_recorrido);
      `);
  }

  private async refreshTripAggregates(vehicleId: number): Promise<void> {
    const pool = await this.database.pool;
    await pool
      .request()
      .input('vId', sql.Int, vehicleId)
      .input('version', sql.VarChar(20), STOP_ALGORITHM_VERSION)
      .query(`
        UPDATE r
        SET cantidad_paradas = ISNULL(x.cantidad, 0),
            duracion_paradas_seg = ISNULL(x.duracion, 0),
            version_algoritmo = ISNULL(r.version_algoritmo, @version)
        FROM dbo.GPS_Recorridos r
        OUTER APPLY (
          SELECT COUNT(*) AS cantidad,
                 ISNULL(SUM(p.duracion_segundos), 0) AS duracion
          FROM dbo.GPS_Paradas p
          WHERE p.id_recorrido = r.id_recorrido
        ) x
        WHERE r.id_vehiculo = @vId;
      `);
  }
}
