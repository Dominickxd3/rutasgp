import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { clockAheadMinutes, shiftMinutes } from '../../../comun/gps/clock-offset';
import { detectGpsStops, gpsDistanceMeters } from '../../../comun/gps/stop-detection';
import { junctionGeometry, OsrmService } from '../../ajusteVial/servicios/osrm.service';
import { auditGps } from '../utilidades/gps-quality';
import { summarizeCoverage } from '../utilidades/phone-coverage';
import { PhoneCoverageService, type PhoneGapCoverage } from './phone-coverage.service';
import { HistoryAuditService } from './history-audit.service';
import { ResponseMemo } from '../utilidades/response-memo';

/** Recorridos ya ajustados a calles que se conservan en memoria (≈ dos días de toda la flota). */
const MEMO_CAPACITY = 150;

interface PositionRow {
  id: number;
  latitude: number;
  longitude: number;
  speed: number | null;
  engine: string | null;
  heading: number | null;
  gpsDate: Date;
}

@Injectable()
export class HistoryService {
  /**
   * Respuestas completas (con ajuste a calles) por intervalo y estado de sus lecturas.
   * Un recorrido cerrado no cambia: la segunda vez se responde sin volver a OSRM.
   * Es `unknown` porque el tipo de la respuesta se infiere de getPositions.
   */
  private readonly memo = new ResponseMemo<unknown>(MEMO_CAPACITY);

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly osrm: OsrmService,
    private readonly audit: HistoryAuditService,
    private readonly phoneCoverage: PhoneCoverageService,
  ) {}

  async listVehicles() {
    const pool = await this.database.pool;
    const result = await pool.request().query<{
      id: number;
      providerId: number;
      plate: string;
      active: boolean;
      firstPosition: Date | null;
      lastPosition: Date | null;
      positionCount: number;
    }>(`
      SELECT v.id_vehiculo AS id, v.id_unidad_proveedor AS providerId,
        v.placa AS plate, v.activo AS active,
        MIN(p.fecha_gps_utc) AS firstPosition,
        MAX(p.fecha_gps_utc) AS lastPosition,
        COUNT_BIG(p.id_posicion) AS positionCount
      FROM dbo.Vehiculos v
      LEFT JOIN dbo.GPS_Posiciones p ON p.id_vehiculo = v.id_vehiculo
      GROUP BY v.id_vehiculo, v.id_unidad_proveedor, v.placa, v.activo
      ORDER BY v.placa;
    `);

    return result.recordset.map((row) => ({
      ...row,
      firstPosition: row.firstPosition?.toISOString() ?? null,
      lastPosition: row.lastPosition?.toISOString() ?? null,
      positionCount: Number(row.positionCount),
    }));
  }

  /**
   * @param roads false = respuesta rápida sin servicios externos (sin ajuste a calles,
   *   sin tramos del celular ni rutas estimadas en los cortes). La web la usa para dibujar
   *   al instante y luego pide la completa.
   */
  async getPositions(vehicleId: number, from: Date, to: Date, page: number, requestedSize: number, roads = true) {
    const pool = await this.database.pool;
    const maxPageSize = this.config.get<number>('history.maxPageSize', 5_000);
    const pageSize = Math.min(Math.max(1, requestedSize), maxPageSize);
    const offset = (page - 1) * pageSize;
    // El intervalo pedido es hora real; las lecturas se buscan con la hora de su reloj.
    const ahead = await this.clockAhead(vehicleId, from, to);
    const storedFrom = shiftMinutes(from, ahead);
    const storedTo = shiftMinutes(to, ahead);
    // La auditoría no depende del resto: se pide al mismo tiempo.
    const auditReport = this.fullAudit(vehicleId, storedFrom, storedTo);
    auditReport.catch(() => undefined); // el error se informa al esperarla más abajo
    const toReal = (date: Date) => shiftMinutes(date, -ahead);
    const request = () => pool.request()
      .input('vehicleId', sql.Int, vehicleId)
      .input('from', sql.DateTime2(3), storedFrom)
      .input('to', sql.DateTime2(3), storedTo);

    const [data, summary, eventsData, priorEventData, sedesData] = await Promise.all([
      request().input('offset', sql.Int, offset).input('pageSize', sql.Int, pageSize)
        .query<PositionRow>(`
          SELECT id_posicion AS id, CONVERT(float, latitud) AS latitude,
            CONVERT(float, longitud) AS longitude,
            CONVERT(float, velocidad_kmh) AS speed, estado_motor AS engine,
            orientacion AS heading, fecha_gps_utc AS gpsDate
          FROM dbo.GPS_Posiciones
          WHERE id_vehiculo = @vehicleId
            AND fecha_gps_utc >= @from AND fecha_gps_utc <= @to
          ORDER BY fecha_gps_utc, id_posicion
          OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY;
        `),
      request().query<{ total: number; firstDate: Date | null; lastDate: Date | null }>(`
        SELECT COUNT_BIG(*) AS total, MIN(fecha_gps_utc) AS firstDate,
          MAX(fecha_gps_utc) AS lastDate
        FROM dbo.GPS_Posiciones
        WHERE id_vehiculo = @vehicleId
          AND fecha_gps_utc >= @from AND fecha_gps_utc <= @to;
      `),
      request().query<{
        id: number;
        sedeId: number;
        sedeNombre: string;
        tipoEvento: 'SALIDA' | 'ENTRADA';
        fechaGpsUtc: Date;
        idPosicion: number;
        latitude: number | null;
        longitude: number | null;
      }>(`
        SELECT e.id_evento AS id,
               e.id_sede AS sedeId,
               s.nombre AS sedeNombre,
               e.tipo_evento AS tipoEvento,
               e.fecha_gps_utc AS fechaGpsUtc,
               e.id_posicion AS idPosicion,
               CONVERT(float, p.latitud) AS latitude,
               CONVERT(float, p.longitud) AS longitude
        FROM dbo.GPS_GeocercaEventos e
        LEFT JOIN dbo.GPS_Sedes s ON s.id_sede = e.id_sede
        LEFT JOIN dbo.GPS_Posiciones p ON p.id_posicion = e.id_posicion
        WHERE e.id_vehiculo = @vehicleId
          AND e.estado <> 'DESCARTADO'
          AND e.fecha_gps_utc >= @from AND e.fecha_gps_utc <= @to
        ORDER BY e.fecha_gps_utc ASC, e.id_evento ASC;
      `),
      request().query<{
        tipoEvento: string;
        fechaGpsUtc: Date;
        sedeNombre: string;
      }>(`
        SELECT TOP 1 e.tipo_evento AS tipoEvento, e.fecha_gps_utc AS fechaGpsUtc, s.nombre AS sedeNombre
        FROM dbo.GPS_GeocercaEventos e
        LEFT JOIN dbo.GPS_Sedes s ON s.id_sede = e.id_sede
        WHERE e.id_vehiculo = @vehicleId
          AND e.estado <> 'DESCARTADO'
          AND e.fecha_gps_utc < @from
        ORDER BY e.fecha_gps_utc DESC;
      `),
      pool.request().query<{
        id_sede: number;
        nombre: string;
        latitud: number;
        longitud: number;
      }>(`
        SELECT id_sede, nombre, CONVERT(float, latitud_referencia) as latitud, CONVERT(float, longitud_referencia) as longitud
        FROM dbo.GPS_Sedes
        WHERE activo = 1;
      `),
    ]);

    // Mismo intervalo y mismas lecturas y eventos = misma respuesta
    const totals = summary.recordset[0];
    const memoKey = [vehicleId, from.toISOString(), to.toISOString(), page, pageSize,
      totals.total, totals.lastDate?.toISOString() ?? '', eventsData.recordset.length].join('|');
    const remembered = roads ? this.memo.get(memoKey) : undefined;
    if (remembered) return remembered as never;

    const rawPoints = data.recordset.map((point) => ({ ...point, gpsDate: toReal(point.gpsDate) }));
    // Asegurar ordenamiento cronológico estricto (Req 10)
    const points = [...rawPoints].sort((a, b) => a.gpsDate.getTime() - b.gpsDate.getTime());

    const gapSeconds = this.config.get<number>('history.gapSeconds', 180);
    const stopSeconds = this.config.get<number>('history.stopSeconds', 180);
    const stopRadius = this.config.get<number>('history.stopRadiusMeters', 40);
    const stopSpeed = this.config.get<number>('history.stopMaximumSpeedKmh', 3);
    const maximumHeartbeat = this.config.get<number>('history.stopMaximumHeartbeatSeconds', 900);
    const gaps: Array<{ from: string; to: string; seconds: number; coordinates?: [number, number][];
      phone?: { deviceName: string; readings: number; road: PhoneGapCoverage['road'] } }> = [];
    let observedDistanceMeters = 0;

    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      const seconds = (current.gpsDate.getTime() - previous.gpsDate.getTime()) / 1_000;
      const distance = gpsDistanceMeters(previous, current);
      const isStationaryHeartbeat = distance <= stopRadius &&
        (current.speed ?? 0) <= stopSpeed && (previous.speed ?? 0) <= stopSpeed &&
        seconds <= maximumHeartbeat;

      if (seconds > gapSeconds && !isStationaryHeartbeat) {
        gaps.push({ from: previous.gpsDate.toISOString(), to: current.gpsDate.toISOString(), seconds });
        continue;
      }
      observedDistanceMeters += distance;
    }

    const trackPoints = points.map((point) => ({
      latitude: point.latitude, longitude: point.longitude, speedKmh: point.speed, time: point.gpsDate.getTime(),
    }));
    const gapStarts = new Set(gaps.map((gap) => Date.parse(gap.from)));
    const covered = roads
      ? await this.phoneCoverage.coverGaps(vehicleId, trackPoints.slice(1)
        .map((after, index) => ({ before: trackPoints[index], after }))
        .filter(({ before, after }) => gapStarts.has(before.time) && after.time > before.time))
      : new Map<number, PhoneGapCoverage>();
    for (const gap of gaps) {
      const phone = covered.get(Date.parse(gap.from));
      if (phone) gap.phone = { deviceName: phone.deviceName, readings: phone.readings.length, road: phone.road };
    }

    // Ayuda visual exclusivamente: Route no es evidencia observada ni modifica
    // distancia, auditoría o posiciones originales. Fallo = intervalo abierto.
    await Promise.all(gaps.map(async (gap) => {
      if (gap.phone || !roads) return; // hay lecturas reales, o respuesta rápida: no se estima
      const first = points.find(point => point.gpsDate.toISOString() === gap.from);
      const last = points.find(point => point.gpsDate.toISOString() === gap.to);
      if (!first || !last) return;
      const route = await this.osrm.estimateRoute(first,last);
      // Sin lecturas que lo respalden no se dibuja una vuelta a la manzana (3 m → 565 m).
      const coordinates = junctionGeometry(
        [first.longitude, first.latitude], [last.longitude, last.latitude], route,
      );
      if (coordinates && coordinates.length > 1) gap.coordinates = coordinates;
    }));
    const detectedStops = detectGpsStops(points, {
      radiusMeters: stopRadius,
      minimumSeconds: stopSeconds,
      maximumSpeedKmh: stopSpeed,
      maximumStationaryGapSeconds: maximumHeartbeat,
    });
    const sedes = sedesData.recordset;
    const stops = detectedStops.map((stop) => {
      const matchedSede = sedes.find((s) => {
        if (!s.latitud || !s.longitud) return false;
        const dist = gpsDistanceMeters(
          { latitude: stop.latitude, longitude: stop.longitude },
          { latitude: s.latitud, longitude: s.longitud },
        );
        return dist <= 150; // radio de sede
      });

      const locationType = matchedSede ? ('SEDE' as const) : ('OTRA' as const);

      return {
        start: stop.startTime.toISOString(),
        end: stop.endTime.toISOString(),
        seconds: stop.durationSeconds,
        latitude: stop.latitude,
        longitude: stop.longitude,
        radiusMeters: stop.radiusMeters,
        samples: stop.samples,
        detectionType: stop.detectionType,
        locationType,
        confidence: stop.confidence,
        confidenceReason: stop.confidenceReason,
        distinctCoordinates: stop.distinctCoordinates,
        hasRepeatedCoordinates: stop.hasRepeatedCoordinates,
        distinctGpsTimestamps: stop.distinctGpsTimestamps,
        maxGapSeconds: stop.maxGapSeconds,
        coverageRatioPct: stop.coverageRatioPct,
        engineState: stop.engineState,
        sedeNombre: matchedSede?.nombre ?? null,
      };
    });

    const events = eventsData.recordset.map((event) => ({ ...event, fechaGpsUtc: toReal(event.fechaGpsUtc) }));
    const hasDepartureInInterval = events.some((e) => e.tipoEvento === 'SALIDA');
    const prior = priorEventData.recordset[0];

    let departureObserved = hasDepartureInInterval;
    let departureNotice: string | null = null;

    if (!departureObserved) {
      if (prior?.tipoEvento === 'SALIDA') {
        departureNotice = `Salida de sede previa no incluida en este rango (registrada el ${toReal(prior.fechaGpsUtc).toISOString()}).`;
      } else {
        departureNotice = 'Salida de sede no observada. La unidad comenzó a ser registrada fuera de las instalaciones.';
      }
    }

    const gapKeys = new Set(gaps.map((gap) => `${gap.from}|${gap.to}`));
    const continuousSegments: PositionRow[][] = [];
    let segment: PositionRow[] = [];
    for (const point of points) {
      const previous = segment.at(-1);
      if (previous && gapKeys.has(`${previous.gpsDate.toISOString()}|${point.gpsDate.toISOString()}`)) {
        if (segment.length > 1) continuousSegments.push(segment);
        segment = [];
      }
      segment.push(point);
    }
    if (segment.length > 1) continuousSegments.push(segment);

    const roadSegments = roads
      ? await this.phoneCoverage.coverEstimated(vehicleId, await this.osrm.matchSegments(continuousSegments), trackPoints)
      : [];

    const response = {
      vehicleId,
      clockCorrectionMinutes: ahead,
      qualityAudit: { ...await auditReport, from: from.toISOString(), to: to.toISOString() },
      statisticsScope: 'returned-page',
      interval: { from: from.toISOString(), to: to.toISOString() },
      pagination: { page, pageSize, total: Number(totals.total), pages: Math.ceil(Number(totals.total) / pageSize) },
      observed: { first: totals.firstDate ? toReal(totals.firstDate).toISOString() : null, last: totals.lastDate ? toReal(totals.lastDate).toISOString() : null },
      statistics: { points: points.length, observedDistanceMeters: Math.round(observedDistanceMeters), gaps: gaps.length, stops: stops.length },
      coverage: summarizeCoverage(trackPoints,
        new Map([...covered].map(([time, phone]) => [time, phone.readings])), gapSeconds),
      gaps,
      stops,
      roadSegments,
      mapMatching: {
        applied: roadSegments.some((item) => item.kind === 'matched'),
        provider: 'OSRM',
        matchedSegments: roadSegments.filter((item) => item.kind === 'matched').length,
        estimatedSegments: roadSegments.filter((item) => item.kind === 'estimated' && item.role !== 'phone-cover').length,
      },
      // id_posicion es BIGINT y llega como texto: se envía como número, igual que en los eventos
      points: points.map((point) => ({ ...point, id: Number(point.id), gpsDate: point.gpsDate.toISOString() })),
      geofenceEvents: events.map((e) => ({
        id: Number(e.id),
        sedeId: Number(e.sedeId),
        sedeNombre: e.sedeNombre,
        tipoEvento: e.tipoEvento,
        fechaGpsUtc: e.fechaGpsUtc.toISOString(),
        idPosicion: Number(e.idPosicion),
        latitude: e.latitude ?? undefined,
        longitude: e.longitude ?? undefined,
      })),
      departureObserved,
      departureNotice,
      stopCriteria: {
        minimumSeconds: stopSeconds,
        radiusMeters: stopRadius,
        maximumSpeedKmh: stopSpeed,
        maximumStationaryGapSeconds: maximumHeartbeat,
      },
      precisionNotice: 'La ruta azul fue ajustada a la red vial con OSRM. Los segmentos discontinuos son estimados o carecen de cobertura GPS y no representan una trayectoria confirmada.',
      /** false = respuesta rápida: falta el ajuste a calles y la cobertura con el celular. */
      roadsIncluded: roads,
    };
    if (roads) this.memo.set(memoKey, response);
    return response;
  }

  /** Adelanto del reloj del vehículo, solo si la mayoría de lecturas recibidas en el intervalo lo confirma. */
  private async clockAhead(vehicleId: number, from: Date, to: Date): Promise<number> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('vehicleId', sql.Int, vehicleId)
      .input('from', sql.DateTime2(3), from)
      .input('to', sql.DateTime2(3), to)
      .query<{ total: number; ahead: number; aheadSeconds: number | null }>(`
        SELECT COUNT(*) AS total,
          ISNULL(SUM(CASE WHEN d.s > 300 THEN 1 ELSE 0 END), 0) AS ahead,
          AVG(CASE WHEN d.s > 300 THEN CONVERT(float, d.s) END) AS aheadSeconds
        FROM dbo.GPS_Posiciones p
        CROSS APPLY (SELECT DATEDIFF(second, p.fecha_recepcion_utc, p.fecha_gps_utc) AS s) d
        WHERE p.id_vehiculo = @vehicleId
          AND p.fecha_gps_utc >= @from AND p.fecha_gps_utc <= DATEADD(hour, 14, @to)
          AND p.fecha_recepcion_utc >= @from AND p.fecha_recepcion_utc <= DATEADD(minute, 2, @to);
      `);
    const row = result.recordset[0];
    return row && row.ahead * 2 > row.total ? clockAheadMinutes(row.aheadSeconds) : 0;
  }

  private async fullAudit(vehicleId:number,from:Date,to:Date) {
    const {points,...report}=await this.audit.inspect(vehicleId,from,to);
    return report;
  }
}
