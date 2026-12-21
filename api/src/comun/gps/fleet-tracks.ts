import sql, { type ConnectionPool } from 'mssql/msnodesqlv8';

import { sqlRequest } from '../../baseDatos/sql-request';
import { clockAheadMinutes, shiftMinutes } from './clock-offset';

export interface FleetReading {
  id: number;
  latitude: number;
  longitude: number;
  time: number; // epoch ms, con el reloj del GPS ya corregido
}

export interface FleetTrack {
  vehicleId: number;
  unitId: number;
  plate: string;
  points: FleetReading[];
}

/** Lecturas de todos los camiones y celulares en el periodo, en orden de tiempo. Solo lee. */
export async function loadFleetTracks(pool: ConnectionPool, from: Date, to: Date): Promise<FleetTrack[]> {
  const result = await sqlRequest(pool, 30_000)
    .input('from', sql.DateTime2(3), from)
    .input('to', sql.DateTime2(3), to)
    .query<{
      id: number; vehicleId: number; unitId: number; plate: string; latitude: number; longitude: number;
      gpsDate: Date; aheadSeconds: number | null;
    }>(`
      SELECT p.id_posicion AS id, v.id_vehiculo AS vehicleId, v.id_unidad_proveedor AS unitId, v.placa AS plate,
        CONVERT(float, p.latitud) AS latitude, CONVERT(float, p.longitud) AS longitude,
        p.fecha_gps_utc AS gpsDate,
        DATEDIFF(second, p.fecha_recepcion_utc, p.fecha_gps_utc) AS aheadSeconds
      FROM dbo.GPS_Posiciones p
      JOIN dbo.Vehiculos v ON v.id_vehiculo = p.id_vehiculo
      -- Hasta 14 h más: un GPS con el reloj adelantado guarda la lectura en hora futura
      WHERE p.fecha_gps_utc >= @from AND p.fecha_gps_utc <= DATEADD(hour, 14, @to)
      ORDER BY p.id_vehiculo, p.fecha_gps_utc;
    `);

  const tracks = new Map<number, FleetTrack>();
  for (const row of result.recordset) {
    const time = shiftMinutes(row.gpsDate, -clockAheadMinutes(row.aheadSeconds)).getTime();
    if (time < from.getTime() || time > to.getTime()) continue;
    let track = tracks.get(row.vehicleId);
    if (!track) {
      track = { vehicleId: row.vehicleId, unitId: Number(row.unitId), plate: row.plate.trim(), points: [] };
      tracks.set(row.vehicleId, track);
    }
    track.points.push({ id: Number(row.id), latitude: row.latitude, longitude: row.longitude, time });
  }
  for (const track of tracks.values()) track.points.sort((a, b) => a.time - b.time);
  return [...tracks.values()];
}
