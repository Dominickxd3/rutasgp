import type { MobileDevice, MobileLocationNotice } from '../servicios/mobile-devices.service';
import { formatMoment } from './device-format';

/** Sin posición GPS en este tiempo = GPS desactualizado. */
export const GPS_STALE_MS = 10 * 60_000;
/** Sin ningún dato del equipo en este tiempo = sin comunicación. */
export const CONTACT_LOST_MS = 30 * 60_000;

export type DeviceCondition =
  | 'gps_desactivado' | 'sin_permiso' | 'sin_comunicacion' | 'gps_desactualizado' | 'operativo' | 'retirado';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export const CONDITION: Record<DeviceCondition, { label: string; tone: Tone }> = {
  gps_desactivado: { label: 'GPS desactivado', tone: 'bad' },
  sin_permiso: { label: 'Sin permiso de ubicación', tone: 'bad' },
  sin_comunicacion: { label: 'Sin comunicación', tone: 'bad' },
  gps_desactualizado: { label: 'GPS desactualizado', tone: 'warn' },
  operativo: { label: 'Operativo', tone: 'ok' },
  retirado: { label: 'Retirado', tone: 'neutral' },
};
/** De lo más urgente a lo normal. */
const PRIORITY: DeviceCondition[] = [
  'gps_desactivado', 'sin_permiso', 'sin_comunicacion', 'gps_desactualizado', 'operativo', 'retirado',
];

export const NOTICE_LABEL: Record<MobileLocationNotice['state'], string> = {
  UBICACION_ACTIVADA: 'Ubicación activada',
  UBICACION_DESACTIVADA: 'Ubicación desactivada',
  PERMISO_UBICACION_FALTANTE: 'Falta el permiso de ubicación',
  APAGADO_REPORTADO: 'Se apagó o reinició',
};

const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);
const older = (value: string | null | undefined, now: number, limit: number) => !(now - time(value) < limit);

export const hasRecentGps = (device: MobileDevice, now: number) => !older(device.lastGpsAt, now, GPS_STALE_MS);
export const hasRecentContact = (device: MobileDevice, now: number) => !older(device.lastSeenAt, now, CONTACT_LOST_MS);

/**
 * Aviso de ubicación que sigue vigente. Uno histórico no cuenta: deja de valer si después
 * llegó una posición GPS, otro aviso o un diagnóstico que dice que todo está activo.
 */
export function currentNotice(device: MobileDevice): MobileLocationNotice | null {
  const notice = device.locationState;
  if (!notice || (notice.state !== 'UBICACION_DESACTIVADA' && notice.state !== 'PERMISO_UBICACION_FALTANTE')) return null;
  const at = time(notice.observedAt);
  if (time(device.lastGpsAt) > at) return null;
  const { diagnostics } = device;
  if (diagnostics && time(diagnostics.observedAt) > at) {
    const solved = notice.state === 'UBICACION_DESACTIVADA' ? diagnostics.locationEnabled : diagnostics.preciseLocationGranted;
    if (solved) return null;
  }
  return notice;
}

/** Funcionamiento del equipo. La asignación es aparte: un celular sin camión puede estar operativo. */
export function deviceCondition(device: MobileDevice, now: number): DeviceCondition {
  if (!device.active) return 'retirado';
  if (!hasRecentContact(device, now)) return 'sin_comunicacion';
  if (hasRecentGps(device, now)) return 'operativo';
  const notice = currentNotice(device);
  if (notice) return notice.state === 'UBICACION_DESACTIVADA' ? 'gps_desactivado' : 'sin_permiso';
  return 'gps_desactualizado';
}

export type DeviceScope = 'todos' | 'asignados' | 'sin_asignar' | 'sin_gps';
export type DeviceSort = 'prioridad' | 'comunicacion' | 'placa';
export interface DeviceFilters {
  scope: DeviceScope;
  query: string;
  condition: DeviceCondition | 'todas';
  sort: DeviceSort;
  retired: boolean;
}

export function deviceCounts(devices: MobileDevice[], now: number) {
  const active = devices.filter((device) => device.active);
  const assigned = active.filter((device) => device.plate).length;
  return {
    todos: active.length,
    asignados: assigned,
    sin_asignar: active.length - assigned,
    sin_gps: active.filter((device) => !hasRecentGps(device, now)).length,
    retirados: devices.length - active.length,
  };
}

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filterDevices(devices: MobileDevice[], filters: DeviceFilters, now: number): MobileDevice[] {
  const term = plain(filters.query.trim());
  const visible = devices.filter((device) => {
    if (device.active === filters.retired) return false;
    if (filters.scope === 'asignados' && !device.plate) return false;
    if (filters.scope === 'sin_asignar' && device.plate) return false;
    if (filters.scope === 'sin_gps' && hasRecentGps(device, now)) return false;
    if (filters.condition !== 'todas' && deviceCondition(device, now) !== filters.condition) return false;
    return !term || [device.plate, device.model, device.lastUser, device.deviceId, device.identity?.imei,
      device.identity?.imei2, device.identity?.serialNumber, ...(device.linkedAccounts ?? [])]
      .some((value) => value && plain(value).includes(term));
  });

  const byPlate = (a: MobileDevice, b: MobileDevice) =>
    Number(!a.plate) - Number(!b.plate) || (a.plate ?? a.deviceId).localeCompare(b.plate ?? b.deviceId, 'es');
  const byContact = (a: MobileDevice, b: MobileDevice) => time(b.lastSeenAt) - time(a.lastSeenAt);
  const rank = (device: MobileDevice) => PRIORITY.indexOf(deviceCondition(device, now));
  return visible.sort((a, b) => {
    if (filters.sort === 'placa') return byPlate(a, b);
    if (filters.sort === 'comunicacion') return byContact(a, b);
    // Primero los que tienen incidencia y llevan camión: son los que dejan sin seguimiento una ruta
    const incident = (device: MobileDevice) => (rank(device) >= PRIORITY.indexOf('operativo') ? 2 : device.plate ? 0 : 1);
    return incident(a) - incident(b) || rank(a) - rank(b) || byPlate(a, b);
  });
}

/** Qué hay que revisar en el equipo; null si funciona o está retirado. */
export function deviceAttention(device: MobileDevice, now: number): { title: string; text: string } | null {
  const condition = deviceCondition(device, now);
  if (condition === 'operativo' || condition === 'retirado') return null;
  const notice = currentNotice(device);
  const reported = notice ? `${NOTICE_LABEL[notice.state]} el ${formatMoment(notice.observedAt)}` : null;
  const lastGps = device.lastGpsAt ? `la última es del ${formatMoment(device.lastGpsAt)}` : 'nunca se ha recibido una';
  const text = condition === 'sin_comunicacion'
    ? `No se reciben datos del equipo desde el ${formatMoment(device.lastSeenAt)}. Puede estar apagado, sin internet o con la app cerrada.`
      + (reported ? ` Último aviso antes de eso: ${reported}.` : '')
    : reported
      ? `${reported}. El equipo se comunica, pero desde entonces no envía posiciones.`
      : `El equipo se comunica, pero no llegan posiciones GPS: ${lastGps}.`;
  return { title: CONDITION[condition].label, text };
}
