import { Injectable } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { OsrmService } from '../../ajusteVial/servicios/osrm.service';
import {
  PAIR_WINDOW_MS, phoneVehicleIdentity, segmentsForMatching, type TrackPoint,
} from '../../dispositivosMoviles/utilidades/track-comparison';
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
        const segments = segmentsForMatching(readings).map((segment) => segment.map((point) => ({
          latitude: point.latitude, longitude: point.longitude, gpsDate: new Date(point.time),
        })));
        const road = (await this.osrm.matchSegments(segments)).map(({ coordinates, kind }) => ({ coordinates, kind }));
        covered.set(before.time, { deviceName: phone.name, readings, road });
      }));
    }
    return covered;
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
