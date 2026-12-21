import type { MobileDevice } from '../servicios/mobile-devices.service';
import type { Tone } from './device-status';

/** Un diagnóstico más antiguo se muestra, pero en gris: ya no describe el estado actual. */
export const DIAGNOSTICS_FRESH_MS = 60 * 60_000;

export interface DiagnosticRow { id: string; label: string; icon: string; value: string | null; tone: Tone }

const GB = 1_000_000_000;
const CONNECTION = { WIFI: 'WiFi', DATOS_MOVILES: 'Datos móviles', OTRA: 'Otra red' } as const;

export function diagnosticsAreFresh(device: MobileDevice, now: number): boolean {
  return Boolean(device.diagnostics && now - Date.parse(device.diagnostics.observedAt) < DIAGNOSTICS_FRESH_MS);
}

/** Indicadores técnicos. `value` null = la app no lo informó («No disponible»). */
export function diagnosticRows(device: MobileDevice, now: number, latestApk: { code: number; name: string } | null): DiagnosticRow[] {
  const data = device.diagnostics ?? null;
  const fresh = diagnosticsAreFresh(device, now);
  const row = (id: string, label: string, icon: string, value: string | null, tone: Tone): DiagnosticRow =>
    ({ id, label, icon, value, tone: value !== null && (fresh || id === 'version') ? tone : 'neutral' });

  const permissions = !data || data.preciseLocationGranted === null ? null
    : !data.preciseLocationGranted ? 'Falta ubicación precisa'
      : data.backgroundLocationGranted === false ? 'Falta «permitir siempre»' : 'Concedidos';
  const accuracy = data?.accuracyMeters ?? null;
  const pending = data?.pendingPositions ?? null;
  const free = data?.storageFreeBytes ?? null;
  const outdated = Boolean(data?.appVersionCode && latestApk && data.appVersionCode < latestApk.code);

  return [
    row('service', 'Servicio GPS', 'pi-map-marker',
      data?.gpsServiceRunning == null ? null : data.gpsServiceRunning ? 'Activo' : 'Detenido', data?.gpsServiceRunning ? 'ok' : 'bad'),
    row('location', 'Ubicación del celular', 'pi-compass',
      data?.locationEnabled == null ? null : data.locationEnabled ? 'Activada' : 'Desactivada', data?.locationEnabled ? 'ok' : 'bad'),
    row('accuracy', 'Precisión GPS', 'pi-bullseye',
      accuracy === null ? null : `${Math.round(accuracy)} ${Math.round(accuracy) === 1 ? 'metro' : 'metros'}`,
      accuracy !== null && accuracy <= 50 ? 'ok' : 'warn'),
    row('connection', 'Conectividad', 'pi-wifi', data?.connection ? CONNECTION[data.connection] : null, 'ok'),
    row('pending', 'Posiciones pendientes', 'pi-database', pending === null ? null : pending.toLocaleString('es-PE'),
      pending === 0 ? 'ok' : 'warn'),
    row('permissions', 'Permisos de ubicación', 'pi-shield', permissions, permissions === 'Concedidos' ? 'ok' : 'bad'),
    row('storage', 'Almacenamiento libre', 'pi-server',
      free === null ? null : free >= GB ? `${Math.round(free / GB)} GB` : `${Math.round(free / 1_000_000)} MB`,
      free !== null && free < GB ? 'warn' : 'neutral'),
    row('version', 'Versión del aplicativo', 'pi-box',
      data?.appVersionName ? `${data.appVersionName}${outdated ? ` · hay ${latestApk?.name}` : ''}` : null, outdated ? 'warn' : 'neutral'),
    row('optimization', 'Optimización de batería', 'pi-bolt',
      data?.batteryUnrestricted == null ? null : data.batteryUnrestricted ? 'Deshabilitada' : 'Habilitada: puede cortar el GPS',
      data?.batteryUnrestricted ? 'ok' : 'warn'),
  ];
}

export function batteryTone(percent: number, charging: boolean | null): Tone {
  if (charging || percent > 20) return 'ok';
  return percent > 10 ? 'warn' : 'bad';
}
