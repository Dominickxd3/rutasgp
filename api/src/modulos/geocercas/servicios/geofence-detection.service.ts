import { Injectable,Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../../../baseDatos/database.service';
import type { StoredGeofence } from '../tipos/geofence.types';
import { distanceToSede,groupBySede } from '../utilidades/geofence-geometry';
import { PhoneWitness,type WitnessReading } from '../utilidades/phone-witness';
import { PlantPresence,type PlantEvent } from '../utilidades/plant-presence';
import { GeofencesService } from './geofences.service';

interface DetectionPoint {
  id: number;
  latitude: number;
  longitude: number;
  gpsDate: Date;
}

/** Al arrancar se releen estas horas para no perder una salida o llegada a medio confirmar. */
const REPLAY_HOURS = 12;

/** Guarda las salidas y entradas de sede. El estado vive en memoria: debe correr en una sola copia de la API. */
@Injectable()
export class GeofenceDetectionService {
  private readonly logger = new Logger(GeofenceDetectionService.name);
  private readonly presences = new Map<string, PlantPresence>();
  /** Celular de cada camión y última lectura del camión, por camión y sede. */
  private readonly witnesses = new Map<string, PhoneWitness>();
  private readonly lastReadings = new Map<string, WitnessReading>();

  constructor(
    private readonly database: DatabaseService,
    private readonly geofences: GeofencesService,
  ) {}

  /** Procesa lecturas de un vehículo y guarda, sin duplicar, sus eventos en dbo.GPS_GeocercaEventos. */
  async evaluatePositions(vehicleId: number, points: DetectionPoint[]): Promise<number> {
    if (points.length === 0) return 0;
    const ordered = [...points].sort((a, b) => a.gpsDate.getTime() - b.gpsDate.getTime());
    let created = 0;

    for (const [sedeId, geofences] of groupBySede(await this.geofences.getActiveGeofences())) {
      const key = `${vehicleId}-${sedeId}`;
      let presence = this.presences.get(key);
      let readings = ordered;
      if (!presence) {
        const restored = await this.restore(vehicleId, sedeId, ordered[0].gpsDate);
        presence = restored.presence;
        readings = [...restored.pending, ...ordered];
        this.presences.set(key, presence);
      }
      for (const point of readings) {
        const event = this.advance(presence, point, geofences);
        if (event && await this.save(vehicleId, sedeId, event)) created += 1;
      }
      const last = readings[readings.length - 1];
      this.lastReadings.set(key, this.witnessReading(last, geofences));
      if (await this.confirmWithPhone(vehicleId, sedeId)) created += 1;
    }
    return created;
  }

  /**
   * Suma las lecturas del celular a bordo para confirmar antes una salida o llegada de su camión.
   * No crea eventos por sí solo: el camión debe haber reportado ya el cruce.
   */
  async evaluateCompanion(deviceId: string, points: DetectionPoint[]): Promise<{ truckId: number; events: number } | null> {
    const pool = await this.database.pool;
    const assigned = await pool.request().input('deviceId', sql.VarChar(128), deviceId).query<{ truckId: number }>(`
      SELECT id_vehiculo AS truckId FROM dbo.GPS_DispositivosMoviles
      WHERE device_id = @deviceId AND activo = 1 AND id_vehiculo IS NOT NULL;
    `);
    if (!assigned.recordset[0]) return null;
    const truckId = Number(assigned.recordset[0].truckId);
    let events = 0;
    for (const [sedeId, geofences] of groupBySede(await this.geofences.getActiveGeofences())) {
      const key = `${truckId}-${sedeId}`;
      const witness = this.witnesses.get(key) ?? new PhoneWitness();
      this.witnesses.set(key, witness);
      witness.add(points.map((point) => this.witnessReading(point, geofences)));
      if (await this.confirmWithPhone(truckId, sedeId)) events += 1;
    }
    return { truckId, events };
  }

  private async confirmWithPhone(truckId: number, sedeId: number): Promise<boolean> {
    const key = `${truckId}-${sedeId}`;
    const presence = this.presences.get(key);
    const truck = this.lastReadings.get(key);
    const event = presence && truck ? this.witnesses.get(key)?.confirm(presence, truck) : null;
    return event ? this.save(truckId, sedeId, event) : false;
  }

  private witnessReading(point: DetectionPoint, geofences: StoredGeofence[]): WitnessReading {
    return {
      latitude: point.latitude, longitude: point.longitude,
      time: point.gpsDate.getTime(), distance: distanceToSede(point, geofences).distance,
    };
  }

  private advance(presence: PlantPresence, point: DetectionPoint, geofences: StoredGeofence[]): PlantEvent | null {
    const { distance, geofenceId } = distanceToSede(point, geofences);
    return presence.next({ id: point.id, time: point.gpsDate.getTime(), distance, geofenceId });
  }

  private async restore(
    vehicleId: number,
    sedeId: number,
    firstDate: Date,
  ): Promise<{ presence: PlantPresence; pending: DetectionPoint[] }> {
    const pool = await this.database.pool;
    const last = (await pool.request()
      .input('vehicleId', sql.Int, vehicleId)
      .input('sedeId', sql.Int, sedeId)
      .query<{ type: string; gpsDate: Date }>(`
        SELECT TOP 1 tipo_evento AS type, fecha_gps_utc AS gpsDate
        FROM dbo.GPS_GeocercaEventos
        WHERE id_vehiculo = @vehicleId AND id_sede = @sedeId AND estado <> 'DESCARTADO'
        ORDER BY fecha_gps_utc DESC, id_evento DESC;
      `)).recordset[0];
    if (!last) return { presence: new PlantPresence(null), pending: [] };

    const pending = await pool.request()
      .input('vehicleId', sql.Int, vehicleId)
      .input('from', sql.DateTime2(3), new Date(Math.max(
        last.gpsDate.getTime(),
        firstDate.getTime() - REPLAY_HOURS * 3_600_000,
      )))
      .input('to', sql.DateTime2(3), firstDate)
      .query<DetectionPoint>(`
        SELECT id_posicion AS id, CONVERT(float, latitud) AS latitude,
               CONVERT(float, longitud) AS longitude, fecha_gps_utc AS gpsDate
        FROM dbo.GPS_Posiciones
        WHERE id_vehiculo = @vehicleId AND fecha_gps_utc > @from AND fecha_gps_utc < @to
        ORDER BY fecha_gps_utc, id_posicion;
      `);
    return {
      presence: new PlantPresence(last.type === 'ENTRADA', last.gpsDate.getTime()),
      pending: pending.recordset,
    };
  }

  private async save(vehicleId: number, sedeId: number, event: PlantEvent): Promise<boolean> {
    const gpsDate = new Date(event.reading.time);
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('vehicleId', sql.Int, vehicleId)
      .input('sedeId', sql.Int, sedeId)
      .input('geofenceId', sql.VarChar(50), event.reading.geofenceId)
      .input('tipoEvento', sql.VarChar(20), event.type)
      .input('gpsDate', sql.DateTime2(3), gpsDate)
      .input('positionId', sql.BigInt, event.reading.id)
      .query<{ inserted: number }>(`
        IF NOT EXISTS (
          SELECT 1 FROM dbo.GPS_GeocercaEventos WITH (UPDLOCK, HOLDLOCK)
          WHERE id_vehiculo = @vehicleId
            AND id_sede = @sedeId
            AND tipo_evento = @tipoEvento
            AND fecha_gps_utc = @gpsDate
        )
        BEGIN
          INSERT INTO dbo.GPS_GeocercaEventos
            (id_vehiculo, id_sede, id_geocerca, tipo_evento, fecha_gps_utc, id_posicion, estado)
          VALUES
            (@vehicleId, @sedeId, @geofenceId, @tipoEvento, @gpsDate, @positionId, 'OBSERVADO');
          SELECT 1 AS inserted;
        END
        ELSE
          SELECT 0 AS inserted;
      `);
    const inserted = result.recordset[0]?.inserted === 1;
    if (inserted) {
      this.logger.log(`Vehículo ${vehicleId}: ${event.type} de la sede ${sedeId} el ${gpsDate.toISOString()}`);
    }
    return inserted;
  }

  /**
   * Sincroniza retroactivamente los eventos de geocercas para las posiciones históricas.
   */
  async syncHistoricalEvents(vehicleId?: number): Promise<{ totalEvents: number }> {
    const pool = await this.database.pool;
    const vehicleRequest = pool.request();
    if (vehicleId) {
      vehicleRequest.input('vehicleId', sql.Int, vehicleId);
    }
    const vehiclesResult = await vehicleRequest.query<{ id_vehiculo: number }>(`
      SELECT id_vehiculo FROM dbo.Vehiculos
      ${vehicleId ? 'WHERE id_vehiculo = @vehicleId' : ''}
      ORDER BY id_vehiculo;
    `);

    let totalEvents = 0;

    for (const row of vehiclesResult.recordset) {
      const positionsResult = await pool
        .request()
        .input('vId', sql.Int, row.id_vehiculo)
        .query<{ id: number; latitude: number; longitude: number; gpsDate: Date }>(`
          SELECT id_posicion AS id, 
                 CONVERT(float, latitud) AS latitude, 
                 CONVERT(float, longitud) AS longitude, 
                 fecha_gps_utc AS gpsDate
          FROM dbo.GPS_Posiciones
          WHERE id_vehiculo = @vId
          ORDER BY fecha_gps_utc, id_posicion;
        `);

      const events = await this.evaluatePositions(row.id_vehiculo, positionsResult.recordset);
      totalEvents += events;
    }

    return { totalEvents };
  }
}
