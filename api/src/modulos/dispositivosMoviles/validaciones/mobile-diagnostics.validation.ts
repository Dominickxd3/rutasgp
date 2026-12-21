import { BadRequestException } from '@nestjs/common';

import { MOBILE_CONNECTIONS, type MobileConnection, type MobileDiagnostics } from '../tipos/mobile-diagnostics.types';

const MAX_AGE_MS = 24 * 60 * 60 * 1_000;
const MAX_FUTURE_MS = 10 * 60 * 1_000;

/** Cuerpo de POST /api/mobile/device/diagnostics. Un dato ausente o null queda como «no informado». */
export function parseMobileDiagnostics(body: unknown, now: number = Date.now()): MobileDiagnostics {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('El diagnóstico no es válido.');
  const raw = body as Record<string, unknown>;

  const number = (name: string, min: number, max: number, integer = true): number | null => {
    const value = raw[name];
    if (value === undefined || value === null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max
      || (integer && !Number.isSafeInteger(value))) {
      throw new BadRequestException(`${name} está fuera de rango.`);
    }
    return value;
  };
  const flag = (name: string): boolean | null => {
    const value = raw[name];
    if (value === undefined || value === null) return null;
    if (typeof value !== 'boolean') throw new BadRequestException(`${name} debe ser verdadero o falso.`);
    return value;
  };

  const observed = number('timestamp', now - MAX_AGE_MS, now + MAX_FUTURE_MS);
  if (observed === null) throw new BadRequestException('timestamp es obligatorio.');
  const connection = raw.connection ?? null;
  if (connection !== null && !MOBILE_CONNECTIONS.includes(connection as MobileConnection)) {
    throw new BadRequestException('connection no es válida.');
  }
  const version = typeof raw.appVersionName === 'string' ? raw.appVersionName.trim().slice(0, 30) : '';

  return {
    observedAt: new Date(observed).toISOString(),
    batteryPercent: number('batteryPercent', 0, 100),
    charging: flag('charging'),
    powerSaveMode: flag('powerSaveMode'),
    batteryUnrestricted: flag('batteryUnrestricted'),
    gpsServiceRunning: flag('gpsServiceRunning'),
    locationEnabled: flag('locationEnabled'),
    preciseLocationGranted: flag('preciseLocationGranted'),
    backgroundLocationGranted: flag('backgroundLocationGranted'),
    accuracyMeters: number('accuracyMeters', 0, 10_000, false),
    connection: connection as MobileConnection | null,
    pendingPositions: number('pendingPositions', 0, 2_147_483_647),
    storageFreeBytes: number('storageFreeBytes', 0, Number.MAX_SAFE_INTEGER),
    storageTotalBytes: number('storageTotalBytes', 0, Number.MAX_SAFE_INTEGER),
    appVersionName: version || null,
    appVersionCode: number('appVersionCode', 1, 2_147_483_647),
  };
}
