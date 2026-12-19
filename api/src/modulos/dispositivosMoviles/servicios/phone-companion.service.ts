import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../../baseDatos/database.service';
import { loadFleetTracks } from '../../../comun/gps/fleet-tracks';
import { findCompanion, type PhoneCompanion } from '../utilidades/phone-companion';
import { phoneVehicleIdentity, type TrackPoint } from '../utilidades/track-comparison';

const CACHE_MS = 60_000;

export interface PhoneCompanionRow extends PhoneCompanion {
  deviceId: string;
  assignedPlate: string | null;
}

/** Comprueba si cada celular viaja con el camión que tiene asignado. Solo lee: no cambia asignaciones. */
@Injectable()
export class PhoneCompanionService {
  private cache: { key: string; expiresAt: number; result: Promise<PhoneCompanionRow[]> } | null = null;

  constructor(private readonly database: DatabaseService) {}

  list(from: Date, to: Date): Promise<PhoneCompanionRow[]> {
    // El fin de «hoy» avanza en cada consulta; por minuto basta para reutilizar el cálculo.
    const key = `${from.getTime()}|${Math.floor(to.getTime() / CACHE_MS)}`;
    if (this.cache?.key === key && this.cache.expiresAt > Date.now()) return this.cache.result;
    const result = this.compute(from, to);
    const entry = { key, expiresAt: Date.now() + CACHE_MS, result };
    this.cache = entry;
    result.catch(() => { if (this.cache === entry) this.cache = null; });
    return result;
  }

  private async compute(from: Date, to: Date): Promise<PhoneCompanionRow[]> {
    const pool = await this.database.pool;
    const [devices, tracks] = await Promise.all([
      pool.request().query<{ deviceId: string; vehicleId: number | null; plate: string | null }>(`
        SELECT d.device_id AS deviceId, d.id_vehiculo AS vehicleId, v.placa AS plate
        FROM dbo.GPS_DispositivosMoviles d
        LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo = d.id_vehiculo
        WHERE d.activo = 1;
      `),
      loadFleetTracks(pool, from, to),
    ]);
    const all = tracks.map((track) => ({
      ...track,
      points: track.points.map((point): TrackPoint => ({ ...point, speedKmh: null })),
    }));
    const trucks = all.filter((track) => !track.plate.startsWith('CEL-'));
    return devices.recordset.map((device) => {
      const { providerUnitId } = phoneVehicleIdentity(device.deviceId);
      const phone = all.find((track) => track.unitId === providerUnitId)?.points ?? [];
      return {
        deviceId: device.deviceId,
        assignedPlate: device.plate?.trim() ?? null,
        ...findCompanion(phone, trucks, device.vehicleId === null ? null : Number(device.vehicleId)),
      };
    });
  }
}
