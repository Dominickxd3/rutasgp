import { Injectable } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { OsrmService, type RoadSegment } from '../../ajusteVial/servicios/osrm.service';
import {
  PAIR_WINDOW_MS, phoneVehicleIdentity, segmentsForMatching, type TrackPoint,
} from '../../dispositivosMoviles/utilidades/track-comparison';
import { estimatedRuns, replaceRuns, splitRun, travelsWithTruck, type EstimatedRun } from '../utilidades/estimated-runs';
import { phoneReadingsForGap } from '../utilidades/phone-coverage';

export interface PhoneGapCoverage {
  deviceName: string;
  readings: TrackPoint[];
  road: Array<{ coordinates: [number, number][]; kind: 'matched' | 'estimated' }>;
}

/** Completa los cortes del GPS del camión con las lecturas reales de su celular. Solo lee. */
@Injectable()
export class PhoneCoverageService {
  constructor(private readonly database: DatabaseService, private readonly osrm: OsrmService) {}

  /** Cortes cubiertos, por la hora (epoch ms) de la última lectura del camión antes del corte. */
  async coverGaps(
    vehicleId: number,
    gaps: Array<{ before: TrackPoint; after: TrackPoint }>,
  ): Promise<Map<number, PhoneGapCoverage>> {
    const covered = new Map<number, PhoneGapCoverage>();
    if (!gaps.length) return covered;

    for (const phone of await this.assignedPhones(vehicleId)) {
      // Antes de asignarlo no consta que el celular fuera en este camión.
      const pending = gaps.filter((gap) => !covered.has(gap.before.time) && gap.before.time >= phone.assignedAt);
      if (!pending.length) continue;
      const points = await this.readings(phone.providerUnitId,
        Math.min(...pending.map((gap) => gap.before.time)) - PAIR_WINDOW_MS,
        Math.max(...pending.map((gap) => gap.after.time)) + PAIR_WINDOW_MS);
      await Promise.all(pending.map(async ({ before, after }) => {
        const readings = phoneReadingsForGap(before, after, points);
        if (!readings) return;
        const road = (await this.phoneRoad(readings)).map(({ coordinates, kind }) => ({ coordinates, kind }));
        covered.set(before.time, { deviceName: phone.name, readings, road });
      }));
    }
    return covered;
  }

  /**
   * Cambia los tramos estimados del recorrido por el camino que registró el celular,
   * solo donde se comprueba que iba en el camión. El resto queda como estaba.
   */
  async coverEstimated(vehicleId: number, segments: RoadSegment[], truck: TrackPoint[]): Promise<RoadSegment[]> {
    const runs = estimatedRuns(segments);
    if (!runs.length) return segments;
    const truckAt = new Map(truck.map((point) => [point.time, point]));
    const replacements = new Map<EstimatedRun, RoadSegment[]>();
    const covered = new Set<EstimatedRun>();

    for (const phone of await this.assignedPhones(vehicleId)) {
      const pending = runs.filter((run) => !covered.has(run) && run.from >= phone.assignedAt);
      if (!pending.length) continue;
      const points = await this.readings(phone.providerUnitId,
        Math.min(...pending.map((run) => run.from)) - PAIR_WINDOW_MS,
        Math.max(...pending.map((run) => run.to)) + PAIR_WINDOW_MS);
      const cover = async (run: EstimatedRun): Promise<boolean> => {
        const before = truckAt.get(run.from);
        const after = truckAt.get(run.to);
        const readings = before && after ? phoneReadingsForGap(before, after, points) : null;
        const inside = truck.filter((point) => point.time >= run.from && point.time <= run.to);
        if (!readings || !travelsWithTruck(inside, points)) return false;
        const road = await this.phoneRoad(readings);
        if (!road.length) return false;
        replacements.set(run, road.map((part) => ({ ...part, role: 'phone-cover' as const })));
        return true;
      };
      await Promise.all(pending.map(async (run) => {
        // Si el grupo entero no se puede probar, se cubren al menos los tramos que sí.
        const parts = splitRun(run, segments);
        if (await cover(run) || (parts.length > 1 && (await Promise.all(parts.map(cover))).some(Boolean))) covered.add(run);
      }));
    }
    return replaceRuns(segments, replacements);
  }

  /**
   * Camino del celular ajustado a calles. Donde el ajuste es dudoso se dibujan sus
   * propias lecturas: están cada pocos segundos, así que no hace falta suponer la calle.
   */
  private async phoneRoad(readings: TrackPoint[]): Promise<RoadSegment[]> {
    const segments = segmentsForMatching(readings).map((segment) => segment.map((point) => ({
      latitude: point.latitude, longitude: point.longitude, gpsDate: new Date(point.time),
    })));
    return (await this.osrm.matchSegments(segments)).map((part) => {
      if (part.kind === 'matched' || part.from === undefined || part.to === undefined) return part;
      const own = readings.filter((point) => point.time >= part.from! && point.time <= part.to!);
      return own.length < 2 ? part
        : { ...part, coordinates: own.map((point): [number, number] => [point.longitude, point.latitude]) };
    });
  }

  private async assignedPhones(vehicleId: number) {
    const pool = await this.database.pool;
    const result = await pool.request().input('vehicleId', sql.Int, vehicleId)
      .query<{ deviceId: string; model: string | null; assignedAt: Date | null }>(`
        SELECT device_id AS deviceId, modelo AS model, fecha_asignacion_utc AS assignedAt
        FROM dbo.GPS_DispositivosMoviles
        WHERE id_vehiculo = @vehicleId AND activo = 1
        ORDER BY ultimo_contacto_utc DESC;
      `);
    return result.recordset.filter((row) => row.assignedAt).map((row) => ({
      providerUnitId: phoneVehicleIdentity(row.deviceId).providerUnitId,
      name: row.model?.replace(/\s*\(Android[^)]*\)\s*$/i, '').trim() || 'Celular',
      assignedAt: row.assignedAt!.getTime(),
    }));
  }

  private async readings(providerUnitId: number, from: number, to: number): Promise<TrackPoint[]> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('unit', sql.Int, providerUnitId)
      .input('from', sql.DateTime2(3), new Date(from))
      .input('to', sql.DateTime2(3), new Date(to))
      .query<{ latitude: number; longitude: number; speedKmh: number | null; gpsDate: Date }>(`
        SELECT CONVERT(float, p.latitud) AS latitude, CONVERT(float, p.longitud) AS longitude,
          CONVERT(float, p.velocidad_kmh) AS speedKmh, p.fecha_gps_utc AS gpsDate
        FROM dbo.GPS_Posiciones p
        WHERE p.id_vehiculo = (SELECT id_vehiculo FROM dbo.Vehiculos WHERE id_unidad_proveedor = @unit)
          AND p.fecha_gps_utc >= @from AND p.fecha_gps_utc <= @to
        ORDER BY p.fecha_gps_utc;
      `);
    return result.recordset.map(({ gpsDate, ...row }) => ({ ...row, time: gpsDate.getTime() }));
  }
}
