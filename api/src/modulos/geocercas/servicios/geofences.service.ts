import { Injectable,Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../../../baseDatos/database.service';
import type { GeofenceEventRecord,LatLng,StoredGeofence } from '../tipos/geofence.types';

/** Consulta de geocercas de sede y de sus eventos. */
@Injectable()
export class GeofencesService {
  private readonly logger = new Logger(GeofencesService.name);

  private cachedGeofences: StoredGeofence[] | null = null;

  private lastCacheTime = 0;

  constructor(private readonly database: DatabaseService) {}

  /** Tras un cambio de geocercas de sede, la siguiente consulta vuelve a leer la base. */
  invalidate(): void {
    this.cachedGeofences = null;
    this.lastCacheTime = 0;
  }

  async getActiveGeofences(): Promise<StoredGeofence[]> {
    const now = Date.now();
    if (this.cachedGeofences && now - this.lastCacheTime < 30_000) {
      return this.cachedGeofences;
    }

    try {
      const pool = await this.database.pool;
      const result = await pool.request().query<{
        id_geocerca: string;
        id_sede: number;
        codigo_sede: string;
        sede_nombre: string;
        nombre: string;
        tipo_forma: string;
        geometria_json: string;
      }>(`
        SELECT g.id_geocerca, g.id_sede, s.codigo_sede, s.nombre AS sede_nombre,
               g.nombre, g.tipo_forma, g.geometria_json
        FROM dbo.GPS_Geocercas g
        JOIN dbo.GPS_Sedes s ON s.id_sede = g.id_sede
        WHERE g.activo = 1 AND s.activo = 1
        ORDER BY s.id_sede, g.nombre;
      `);

      this.cachedGeofences = result.recordset.map((row) => {
        let vertices: LatLng[] = [];
        let radius: number | undefined;
        try {
          const parsed = JSON.parse(row.geometria_json) as {
            vertices?: LatLng[];
            radius?: number;
          };
          if (Array.isArray(parsed.vertices)) {
            vertices = parsed.vertices;
          }
          if (typeof parsed.radius === 'number') {
            radius = parsed.radius;
          }
        } catch {
          // fallback
        }
        return {
          idGeocerca: row.id_geocerca,
          idSede: row.id_sede,
          sedeCodigo: row.codigo_sede,
          sedeNombre: row.sede_nombre,
          nombre: row.nombre,
          tipoForma: row.tipo_forma as 'POLIGONO' | 'CIRCULO',
          vertices,
          radius,
        };
      });

      this.lastCacheTime = now;
      return this.cachedGeofences;
    } catch (error) {
      this.logger.warn(`No se pudieron cargar las geocercas desde BD: ${error}`);
      return [];
    }
  }

  /**
   * Consulta los eventos registrados en dbo.GPS_GeocercaEventos.
   */
  async getEvents(
    vehicleId?: number,
    from?: Date,
    to?: Date,
    limit = 200,
  ): Promise<GeofenceEventRecord[]> {
    const pool = await this.database.pool;
    const req = pool.request().input('limit', sql.Int, Math.min(Math.max(1, limit), 1000));

    let whereClause = '1=1';
    if (vehicleId) {
      req.input('vehicleId', sql.Int, vehicleId);
      whereClause += ' AND e.id_vehiculo = @vehicleId';
    }
    if (from) {
      req.input('from', sql.DateTime2(3), from);
      whereClause += ' AND e.fecha_gps_utc >= @from';
    }
    if (to) {
      req.input('to', sql.DateTime2(3), to);
      whereClause += ' AND e.fecha_gps_utc <= @to';
    }

    const result = await req.query<{
      id_evento: number;
      id_vehiculo: number;
      placa: string;
      id_sede: number;
      sede_nombre: string;
      id_geocerca: string | null;
      geocerca_nombre: string | null;
      tipo_evento: string;
      fecha_gps_utc: Date;
      id_posicion: number;
      latitud: number;
      longitud: number;
      velocidad_kmh: number;
      estado: string;
    }>(`
      SELECT TOP (@limit)
        e.id_evento, e.id_vehiculo, v.placa, e.id_sede, s.nombre AS sede_nombre,
        e.id_geocerca, g.nombre AS geocerca_nombre, e.tipo_evento, e.fecha_gps_utc,
        e.id_posicion, CONVERT(float, p.latitud) AS latitud, 
        CONVERT(float, p.longitud) AS longitud,
        CONVERT(float, p.velocidad_kmh) AS velocidad_kmh, e.estado
      FROM dbo.GPS_GeocercaEventos e
      JOIN dbo.Vehiculos v ON v.id_vehiculo = e.id_vehiculo
      JOIN dbo.GPS_Sedes s ON s.id_sede = e.id_sede
      LEFT JOIN dbo.GPS_Geocercas g ON g.id_geocerca = e.id_geocerca
      JOIN dbo.GPS_Posiciones p ON p.id_posicion = e.id_posicion
      WHERE ${whereClause}
      ORDER BY e.fecha_gps_utc DESC;
    `);

    return result.recordset.map((row) => ({
      idEvento: Number(row.id_evento),
      idVehiculo: row.id_vehiculo,
      placa: row.placa,
      idSede: row.id_sede,
      sedeNombre: row.sede_nombre,
      idGeocerca: row.id_geocerca,
      geocercaNombre: row.geocerca_nombre,
      tipoEvento: row.tipo_evento as 'SALIDA' | 'ENTRADA',
      fechaGpsUtc: row.fecha_gps_utc.toISOString(),
      idPosicion: Number(row.id_posicion),
      latitud: row.latitud,
      longitud: row.longitud,
      velocidadKmh: row.velocidad_kmh,
      estado: row.estado,
    }));
  }
}
