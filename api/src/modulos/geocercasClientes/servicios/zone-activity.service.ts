import { Injectable, NotFoundException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { zoneBounds, zoneVisits, type ZoneVisit } from '../utilidades/zone-visits';
import type { ClientGeofenceGeometry } from '../validaciones/client-geofences.validation';

const LIMA_OFFSET_MS = 5 * 3_600_000;

/**
 * Entradas, salidas y permanencia de vehículos en una ubicación durante un día,
 * calculadas desde las lecturas GPS (solo lectura). Sirve para clientes, zonas y
 * sedes; para las sedes, las salidas y retornos oficiales siguen siendo los eventos.
 */
@Injectable()
export class ZoneActivityService {
  constructor(private readonly database: DatabaseService) {}

  async activity(id: string, day: string): Promise<{ day: string; visits: ZoneVisit[] }> {
    const geometry = await this.geometry(id);
    const from = new Date(Date.parse(`${day}T00:00:00Z`) + LIMA_OFFSET_MS);
    const to = new Date(from.getTime() + 24 * 3_600_000);
    const box = zoneBounds(geometry);
    const pool = await this.database.pool;
    const rows = (await pool.request()
      .input('from', sql.DateTime2(3), from)
      .input('to', sql.DateTime2(3), to)
      .input('minLat', sql.Float, box.minLat).input('maxLat', sql.Float, box.maxLat)
      .input('minLon', sql.Float, box.minLon).input('maxLon', sql.Float, box.maxLon)
      .query<{ vehicleId: number; plate: string; latitude: number; longitude: number; time: Date }>(`
        SELECT p.id_vehiculo AS vehicleId, v.placa AS plate, CONVERT(float, p.latitud) AS latitude,
               CONVERT(float, p.longitud) AS longitude, p.fecha_gps_utc AS time
        FROM dbo.GPS_Posiciones p
        JOIN dbo.Vehiculos v ON v.id_vehiculo = p.id_vehiculo
        WHERE p.fecha_gps_utc >= @from AND p.fecha_gps_utc < @to
          AND p.latitud BETWEEN @minLat AND @maxLat AND p.longitud BETWEEN @minLon AND @maxLon
          AND v.placa NOT LIKE 'CEL-%';
      `)).recordset;
    const now = new Date();
    return { day, visits: zoneVisits(geometry, rows.map((r) => ({ ...r, vehicleId: Number(r.vehicleId), time: new Date(r.time) })),
      to < now ? to : now) };
  }

  /** La ubicación puede ser de cliente/zona o una geocerca de sede. */
  private async geometry(id: string): Promise<ClientGeofenceGeometry> {
    const pool = await this.database.pool;
    const row = (await pool.request().input('id', sql.VarChar(64), id).query<{ geometria_json: string; tipo_forma: string }>(`
      SELECT geometria_json, tipo_forma FROM dbo.GPS_GeocercasCliente WHERE id_geocerca = @id
      UNION ALL
      SELECT geometria_json, tipo_forma FROM dbo.GPS_Geocercas WHERE id_geocerca = @id;
    `)).recordset[0];
    if (!row) throw new NotFoundException('La ubicación no existe.');
    const parsed = JSON.parse(row.geometria_json) as Partial<ClientGeofenceGeometry> & { radius?: number };
    if (Array.isArray((parsed as { vertices?: unknown }).vertices)) {
      return { shape: 'polygon', vertices: (parsed as { vertices: Array<{ latitude: number; longitude: number }> }).vertices };
    }
    const circle = parsed as { latitude: number; longitude: number; radius: number };
    return { shape: 'circle', latitude: circle.latitude, longitude: circle.longitude, radius: circle.radius };
  }
}
