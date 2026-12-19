import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../../baseDatos/database.service';
import { loadFleetTracks, type FleetTrack } from '../../../comun/gps/fleet-tracks';
import type { PlantMovementRow, PlantTrip } from '../tipos/geofence.types';
import { distanceToSede, groupBySede } from '../utilidades/geofence-geometry';
import { PlantPresence } from '../utilidades/plant-presence';
import { GeofencesService } from './geofences.service';

const CACHE_MS = 30_000;

/**
 * Salidas y retornos a planta de camiones y celulares, calculados desde las lecturas GPS.
 * Solo lee: sirve también para días anteriores al algoritmo nuevo sin cambiar lo guardado.
 */
@Injectable()
export class PlantMovementsService {
  private cache: { key: string; expiresAt: number; result: Promise<PlantMovementRow[]> } | null = null;

  constructor(
    private readonly database: DatabaseService,
    private readonly geofences: GeofencesService,
  ) {}

  list(from: Date, to: Date): Promise<PlantMovementRow[]> {
    const key = `${from.getTime()}|${Math.floor(to.getTime() / CACHE_MS)}`;
    if (this.cache?.key === key && this.cache.expiresAt > Date.now()) return this.cache.result;
    const entry = { key, expiresAt: Date.now() + CACHE_MS, result: this.compute(from, to) };
    this.cache = entry;
    entry.result.catch(() => { if (this.cache === entry) this.cache = null; });
    return entry.result;
  }

  private async compute(from: Date, to: Date): Promise<PlantMovementRow[]> {
    const pool = await this.database.pool;
    const [geofences, tracks, phones] = await Promise.all([
      this.geofences.getActiveGeofences(),
      loadFleetTracks(pool, from, to),
      pool.request().query<{ phonePlate: string; model: string | null; assignedPlate: string | null }>(`
        SELECT 'CEL-' + UPPER(LEFT(d.device_id, 8)) AS phonePlate, d.modelo AS model, v.placa AS assignedPlate
        FROM dbo.GPS_DispositivosMoviles d
        LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo = d.id_vehiculo;
      `),
    ]);
    const phoneByPlate = new Map(phones.recordset.map((phone) => [phone.phonePlate, phone]));

    const rows: PlantMovementRow[] = [];
    for (const [sedeId, sede] of groupBySede(geofences)) {
      for (const track of tracks) {
        const phone = phoneByPlate.get(track.plate);
        rows.push({
          vehicleId: track.vehicleId,
          plate: track.plate,
          kind: track.plate.startsWith('CEL-') ? 'CELULAR' : 'CAMION',
          model: phone?.model ?? null,
          assignedPlate: phone?.assignedPlate?.trim() ?? null,
          sedeId,
          sedeName: sede[0].sedeNombre,
          ...this.follow(track, sede),
        });
      }
    }
    return rows;
  }

  private follow(track: FleetTrack, sede: Parameters<typeof distanceToSede>[1]) {
    const presence = new PlantPresence(null);
    const trips: PlantTrip[] = [];
    for (const point of track.points) {
      const { distance, geofenceId } = distanceToSede(point, sede);
      const event = presence.next({ id: point.id, time: point.time, distance, geofenceId });
      if (!event) continue;
      const moment = {
        at: new Date(event.reading.time).toISOString(),
        between: event.window && {
          from: new Date(event.window.from).toISOString(),
          to: new Date(event.window.to).toISOString(),
        },
      };
      const open = trips.at(-1);
      if (event.type === 'SALIDA') trips.push({ departure: moment, return: null });
      else if (open && !open.return) open.return = moment;
      else trips.push({ departure: null, return: moment });
    }
    return {
      place: presence.place ?? 'RUTA',
      lastReadingAt: new Date(track.points[track.points.length - 1].time).toISOString(),
      trips,
    };
  }
}
