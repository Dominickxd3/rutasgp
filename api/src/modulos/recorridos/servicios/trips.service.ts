import { Injectable,NotFoundException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../../../baseDatos/database.service';
import {
STOP_ALGORITHM_VERSION
} from '../../../comun/gps/stop-detection';
import { clockAheadMinutes,shiftMinutes } from '../../../comun/gps/clock-offset';
import { detectTripStops,resolveTripState,summarizeTripPoints } from '../utilidades/trip-metrics';
import type { PositionPoint,StopManualSample,TripStopRecord,TripSummary } from '../tipos/trip.types';

/** Consulta de recorridos y paradas. Solo lee; la escritura está en TripConsolidationService. */
@Injectable()
export class TripsService {
  constructor(
    private readonly database: DatabaseService,
  ) {}

  /**
   * Lista los recorridos consolidados con filtros por fecha, vehículo y estado.
   */
  async getTrips(filters?: {
    tripId?: number;
    date?: string;
    vehicleId?: number;
    estado?: string;
  }): Promise<TripSummary[]> {
    const pool = await this.database.pool;
    const req = pool.request();

    let queryStr = `
      SELECT r.id_recorrido AS idRecorrido,
             r.id_vehiculo AS idVehiculo,
             v.placa,
             r.id_sede AS idSede,
             s.nombre AS sedeNombre,
             r.fecha_inicio_utc AS fechaInicioUtc,
             r.fecha_fin_utc AS fechaFinUtc,
             r.duracion_segundos AS duracionSegundos,
             CONVERT(float, r.distancia_observada_m) AS distanciaObservadaM,
             r.cantidad_puntos AS cantidadPuntos,
             r.cantidad_intervalos_sin_datos AS cantidadGaps,
             CONVERT(float, r.cobertura_gps_pct) AS coberturaGpsPct,
             r.cantidad_paradas AS cantidadParadas,
             r.duracion_paradas_seg AS duracionParadasSeg,
             r.estado,
             r.version_algoritmo AS versionAlgoritmo,
             r.fecha_procesamiento_utc AS fechaProcesamientoUtc,
             CASE WHEN salida.estado IN ('OBSERVADO','CONFIRMADO') THEN 1 ELSE 0 END AS origenObservado,
             DATEDIFF(second, inicio.fecha_recepcion_utc, inicio.fecha_gps_utc) AS adelantoSeg,
             CONVERT(float, inicio.latitud) AS salidaLatitud,
             CONVERT(float, inicio.longitud) AS salidaLongitud
      FROM dbo.GPS_Recorridos r
      JOIN dbo.Vehiculos v ON v.id_vehiculo = r.id_vehiculo
      LEFT JOIN dbo.GPS_Sedes s ON s.id_sede = r.id_sede
      LEFT JOIN dbo.GPS_GeocercaEventos salida ON salida.id_evento = r.id_evento_salida
      LEFT JOIN dbo.GPS_Posiciones inicio ON inicio.id_posicion = r.id_posicion_inicio
      WHERE 1=1
    `;

    if (filters?.tripId) {
      req.input('tripId', sql.BigInt, filters.tripId);
      queryStr += ` AND r.id_recorrido = @tripId`;
    }

    if (filters?.vehicleId) {
      req.input('vId', sql.Int, filters.vehicleId);
      queryStr += ` AND r.id_vehiculo = @vId`;
    }

    if (filters?.estado) {
      req.input('estado', sql.VarChar(20), filters.estado);
      // El estado de un recorrido abierto se recalcula abajo; no se puede descartar aquí.
      queryStr += ` AND (r.estado = @estado OR r.fecha_fin_utc IS NULL)`;
    }

    if (filters?.date) {
      // Día de Lima (UTC - 5). Se amplía porque un GPS con reloj adelantado guarda
      // la salida en una hora posterior; el día exacto se filtra ya corregido.
      const dayStart = new Date(`${filters.date}T05:00:00Z`);
      if (Number.isNaN(dayStart.getTime())) return [];
      req.input('dayStart', sql.DateTime2(3), dayStart);
      queryStr += ` AND r.fecha_inicio_utc >= @dayStart AND r.fecha_inicio_utc < DATEADD(hour, 38, @dayStart)`;
    }

    queryStr += ` ORDER BY r.fecha_inicio_utc DESC, r.id_recorrido DESC;`;

    const result = await req.query<TripSummary & { adelantoSeg: number | null }>(queryStr);
    const trips: TripSummary[] = result.recordset
      .map(({ adelantoSeg, ...row }) => {
        const ahead = clockAheadMinutes(adelantoSeg);
        return {
          ...row,
          idRecorrido: Number(row.idRecorrido),
          fechaInicioUtc: shiftMinutes(new Date(row.fechaInicioUtc), -ahead).toISOString(),
          fechaFinUtc: row.fechaFinUtc ? shiftMinutes(new Date(row.fechaFinUtc), -ahead).toISOString() : null,
          fechaProcesamientoUtc: new Date(row.fechaProcesamientoUtc).toISOString(),
          origenObservado: Boolean(row.origenObservado),
          desfaseRelojMin: ahead || null,
        };
      })
      .filter((trip) => !filters?.date
        || shiftMinutes(new Date(trip.fechaInicioUtc), -300).toISOString().slice(0, 10) === filters.date)
      .sort((a, b) => b.fechaInicioUtc.localeCompare(a.fechaInicioUtc) || b.idRecorrido - a.idRecorrido);
    await this.refreshFromReadings(trips, Boolean(filters?.date || filters?.tripId));
    return filters?.estado ? trips.filter((trip) => trip.estado === filters.estado) : trips;
  }

  /**
   * La base solo consolida un recorrido cuando el vehículo sale o entra a la sede,
   * así que uno abierto conserva las métricas de sus primeros minutos. Aquí se
   * calculan con todas sus lecturas. De uno cerrado con cortes solo se separa la
   * distancia sin señal. Solo lee: no modifica GPS_Recorridos.
   */
  private async refreshFromReadings(trips: TripSummary[], includeClosed: boolean): Promise<void> {
    const selected = trips.filter((trip) => trip.fechaFinUtc === null || (includeClosed && trip.cantidadGaps > 0));
    if (!selected.length) return;

    const pool = await this.database.pool;
    const request = pool.request();
    const ids = selected.map((trip, index) => {
      request.input(`r${index}`, sql.BigInt, trip.idRecorrido);
      return `@r${index}`;
    });
    const result = await request.query<PositionPoint & { tripId: number }>(`
      SELECT r.id_recorrido AS tripId,
             p.id_posicion AS id,
             CONVERT(float, p.latitud) AS latitude,
             CONVERT(float, p.longitud) AS longitude,
             CONVERT(float, p.velocidad_kmh) AS speed,
             p.estado_motor AS engine,
             p.orientacion AS heading,
             p.fecha_gps_utc AS gpsDate
      FROM dbo.GPS_Recorridos r
      JOIN dbo.GPS_Posiciones p
        ON p.id_vehiculo = r.id_vehiculo AND p.fecha_gps_utc >= r.fecha_inicio_utc
        AND (r.fecha_fin_utc IS NULL OR p.fecha_gps_utc <= r.fecha_fin_utc)
      WHERE r.id_recorrido IN (${ids.join(', ')})
      ORDER BY p.fecha_gps_utc, p.id_posicion;
    `);

    const pointsByTrip = new Map<number, typeof result.recordset>();
    for (const row of result.recordset) {
      const key = Number(row.tripId);
      const list = pointsByTrip.get(key);
      if (list) list.push(row);
      else pointsByTrip.set(key, [row] as typeof result.recordset);
    }

    const now = Date.now();
    for (const trip of selected) {
      const points = pointsByTrip.get(trip.idRecorrido);
      if (!points?.length) continue;

      const summary = summarizeTripPoints(points);
      trip.distanciaSinSenalM = Math.round(summary.gapDistanceMeters);
      if (trip.fechaFinUtc !== null) continue;
      const stops = detectTripStops(points);

      trip.distanciaObservadaM = Number(summary.distanceMeters.toFixed(2));
      trip.cantidadPuntos = points.length;
      trip.cantidadGaps = summary.gapCount;
      trip.coberturaGpsPct = summary.coveragePct;
      trip.duracionSegundos = summary.durationSeconds;
      trip.cantidadParadas = stops.length;
      trip.duracionParadasSeg = stops.reduce((sum, stop) => sum + stop.durationSeconds, 0);
      trip.versionAlgoritmo = STOP_ALGORITHM_VERSION;
      trip.fechaProcesamientoUtc = new Date(now).toISOString();
      trip.estado = resolveTripState({
        isClosed: false,
        endReason: 'SIN_RETORNO',
        gapCount: summary.gapCount,
        lastObservedAt: shiftMinutes(points[points.length - 1].gpsDate, -(trip.desfaseRelojMin ?? 0)),
        now,
      });
    }
  }

  /**
   * Recupera las paradas de un recorrido con toda la evidencia y trazabilidad.
   */
  async getTripStops(tripId: number): Promise<{
    recorrido: TripSummary;
    paradas: TripStopRecord[];
  }> {
    const [recorrido] = await this.getTrips({ tripId });
    if (!recorrido) {
      throw new NotFoundException(`No existe el recorrido ${tripId}.`);
    }

    const pool = await this.database.pool;
    const result = await pool
      .request()
      .input('tripId', sql.BigInt, tripId)
      .query<{
        id_parada: number;
        id_recorrido: number | null;
        id_vehiculo: number;
        placa: string;
        fecha_inicio_utc: Date;
        fecha_fin_utc: Date;
        duracion_segundos: number;
        latitud: number;
        longitud: number;
        tipo_deteccion: string;
        tipo_ubicacion: string;
        nivel_confianza: string;
        motivo_confianza: string | null;
        criterio_deteccion: string;
        id_sede: number | null;
        version_algoritmo: string;
        id_posicion_inicio: number | null;
        id_posicion_fin: number | null;
        muestras_gps: number;
        coordenadas_distintas: number;
        timestamps_distintos: number;
        intervalo_maximo_seg: number;
        cobertura_temporal_pct: number;
        coordenadas_repetidas: boolean;
        estado_motor_dominante: string;
      }>(`
        SELECT p.id_parada, p.id_recorrido, p.id_vehiculo, v.placa,
               p.fecha_inicio_utc, p.fecha_fin_utc, p.duracion_segundos,
               CONVERT(float, p.latitud) AS latitud,
               CONVERT(float, p.longitud) AS longitud,
               p.tipo_deteccion, p.tipo_ubicacion, p.nivel_confianza,
               p.motivo_confianza, p.criterio_deteccion, p.id_sede, p.version_algoritmo,
               p.id_posicion_inicio, p.id_posicion_fin, p.muestras_gps,
               p.coordenadas_distintas, p.timestamps_distintos,
               p.intervalo_maximo_seg,
               CONVERT(float, p.cobertura_temporal_pct) AS cobertura_temporal_pct,
               p.coordenadas_repetidas, p.estado_motor_dominante
        FROM dbo.GPS_Paradas p
        JOIN dbo.Vehiculos v ON v.id_vehiculo = p.id_vehiculo
        WHERE p.id_recorrido = @tripId
        ORDER BY p.fecha_inicio_utc ASC;
      `);

    return {
      recorrido,
      paradas: result.recordset.map((row) => ({
        idParada: Number(row.id_parada),
        idRecorrido: row.id_recorrido === null ? null : Number(row.id_recorrido),
        idVehiculo: row.id_vehiculo,
        placa: row.placa,
        fechaInicioUtc: row.fecha_inicio_utc.toISOString(),
        fechaFinUtc: row.fecha_fin_utc.toISOString(),
        duracionSegundos: row.duracion_segundos,
        latitud: row.latitud,
        longitud: row.longitud,
        tipoDeteccion: row.tipo_deteccion,
        tipoUbicacion: row.tipo_ubicacion,
        nivelConfianza: row.nivel_confianza,
        motivoConfianza: row.motivo_confianza,
        criterioDeteccion: row.criterio_deteccion,
        idSede: row.id_sede,
        versionAlgoritmo: row.version_algoritmo,
        idPosicionInicio: row.id_posicion_inicio === null ? null : Number(row.id_posicion_inicio),
        idPosicionFin: row.id_posicion_fin === null ? null : Number(row.id_posicion_fin),
        muestrasGps: row.muestras_gps,
        coordenadasDistintas: row.coordenadas_distintas,
        timestampsDistintos: row.timestamps_distintos,
        intervaloMaximoSeg: row.intervalo_maximo_seg,
        coberturaTemporalPct: row.cobertura_temporal_pct,
        coordenadasRepetidas: Boolean(row.coordenadas_repetidas),
        estadoMotorDominante: row.estado_motor_dominante,
      })),
    };
  }

  /**
   * Devuelve una muestra estratificada por nivel de confianza para validación
   * manual contra controles de acceso o partes del conductor.
   */
  async getStopsSample(filters?: {
    date?: string;
    vehicleId?: number;
    perLevel?: number;
  }): Promise<StopManualSample[]> {
    const perLevel = Math.min(50, Math.max(1, filters?.perLevel ?? 5));
    const pool = await this.database.pool;
    const req = pool.request().input('perLevel', sql.Int, perLevel);

    let where = '1=1';
    if (filters?.date) {
      req.input('targetDate', sql.VarChar(10), filters.date);
      where += ` AND CONVERT(varchar(10), DATEADD(hour, -5, p.fecha_inicio_utc), 120) = @targetDate`;
    }
    if (filters?.vehicleId) {
      req.input('vId', sql.Int, filters.vehicleId);
      where += ` AND p.id_vehiculo = @vId`;
    }

    const result = await req.query<{
      id_parada: number;
      id_recorrido: number | null;
      id_vehiculo: number;
      placa: string;
      estado_recorrido: string | null;
      fecha_inicio_utc: Date;
      fecha_fin_utc: Date;
      duracion_segundos: number;
      latitud: number;
      longitud: number;
      tipo_deteccion: string;
      tipo_ubicacion: string;
      nivel_confianza: string;
      motivo_confianza: string | null;
      criterio_deteccion: string;
      version_algoritmo: string;
      id_posicion_inicio: number | null;
      id_posicion_fin: number | null;
      muestras_gps: number;
      coordenadas_distintas: number;
      timestamps_distintos: number;
      intervalo_maximo_seg: number;
      cobertura_temporal_pct: number;
    }>(`
      WITH ranked AS (
        SELECT p.id_parada, p.id_recorrido, p.id_vehiculo, v.placa,
               r.estado AS estado_recorrido,
               p.fecha_inicio_utc, p.fecha_fin_utc, p.duracion_segundos,
               CONVERT(float, p.latitud) AS latitud,
               CONVERT(float, p.longitud) AS longitud,
               p.tipo_deteccion, p.tipo_ubicacion, p.nivel_confianza,
               p.motivo_confianza, p.criterio_deteccion, p.version_algoritmo,
               p.id_posicion_inicio, p.id_posicion_fin, p.muestras_gps,
               p.coordenadas_distintas, p.timestamps_distintos,
               p.intervalo_maximo_seg,
               CONVERT(float, p.cobertura_temporal_pct) AS cobertura_temporal_pct,
               ROW_NUMBER() OVER (
                 PARTITION BY p.nivel_confianza
                 ORDER BY NEWID()
               ) AS rn
        FROM dbo.GPS_Paradas p
        JOIN dbo.Vehiculos v ON v.id_vehiculo = p.id_vehiculo
        LEFT JOIN dbo.GPS_Recorridos r ON r.id_recorrido = p.id_recorrido
        WHERE ${where}
      )
      SELECT id_parada, id_recorrido, id_vehiculo, placa, estado_recorrido,
             fecha_inicio_utc, fecha_fin_utc, duracion_segundos,
             latitud, longitud, tipo_deteccion, tipo_ubicacion,
             nivel_confianza, motivo_confianza, criterio_deteccion, version_algoritmo,
             id_posicion_inicio, id_posicion_fin, muestras_gps,
             coordenadas_distintas, timestamps_distintos,
             intervalo_maximo_seg, cobertura_temporal_pct
      FROM ranked
      WHERE rn <= @perLevel
      ORDER BY CASE nivel_confianza WHEN 'ALTA' THEN 1 WHEN 'MEDIA' THEN 2 ELSE 3 END,
               fecha_inicio_utc DESC;
    `);

    return result.recordset.map((row) => ({
      idParada: Number(row.id_parada),
      idRecorrido: row.id_recorrido === null ? null : Number(row.id_recorrido),
      idVehiculo: row.id_vehiculo,
      placa: row.placa,
      estadoRecorrido: row.estado_recorrido,
      fechaInicioUtc: row.fecha_inicio_utc.toISOString(),
      fechaFinUtc: row.fecha_fin_utc.toISOString(),
      duracionSegundos: row.duracion_segundos,
      latitud: row.latitud,
      longitud: row.longitud,
      tipoDeteccion: row.tipo_deteccion,
      tipoUbicacion: row.tipo_ubicacion,
      nivelConfianza: row.nivel_confianza,
      motivoConfianza: row.motivo_confianza,
      criterioDeteccion: row.criterio_deteccion,
      versionAlgoritmo: row.version_algoritmo,
      idPosicionInicio: row.id_posicion_inicio === null ? null : Number(row.id_posicion_inicio),
      idPosicionFin: row.id_posicion_fin === null ? null : Number(row.id_posicion_fin),
      muestrasGps: row.muestras_gps,
      coordenadasDistintas: row.coordenadas_distintas,
      timestampsDistintos: row.timestamps_distintos,
      intervaloMaximoSeg: row.intervalo_maximo_seg,
      coberturaTemporalPct: row.cobertura_temporal_pct,
      requiereValidacionFisica: true,
    }));
  }
}
