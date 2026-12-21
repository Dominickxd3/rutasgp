import { apiFetch } from '../../../compartido/api/api-fetch';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';

export interface MobileDevice {
  deviceId: string;
  model: string | null;
  lastUser: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastGpsAt?: string | null;
  /** Última posición recibida; puede ser antigua (mirar `lastGpsAt`). */
  lastPosition?: { latitude: number; longitude: number } | null;
  /** Último diagnóstico enviado por la app; null si su versión aún no lo envía. */
  diagnostics?: MobileDiagnostics | null;
  locationState?: MobileLocationNotice | null;
  lastLocationIncident?: MobileLocationNotice | null;
  vehicleId: number | null;
  plate: string | null;
  providerUnitId: number | null;
  assignedBy: string | null;
  assignedAt: string | null;
  active: boolean;
  /** IMEI y número de serie anotados a mano (*#06#): Android no deja que la app los lea. */
  identity?: MobileDeviceIdentity;
  /** Cuentas que solo pueden entrar desde este celular. */
  linkedAccounts?: string[];
}

export interface MobileDeviceIdentity {
  imei: string | null;
  imei2: string | null;
  serialNumber: string | null;
}

export interface MobileLocationNotice {
  state: 'UBICACION_ACTIVADA' | 'UBICACION_DESACTIVADA' | 'PERMISO_UBICACION_FALTANTE' | 'APAGADO_REPORTADO';
  plate: string;
  observedAt: string;
}

/** null en un dato = la app no pudo leerlo. */
export interface MobileDiagnostics {
  observedAt: string;
  batteryPercent: number | null;
  charging: boolean | null;
  powerSaveMode: boolean | null;
  batteryUnrestricted: boolean | null;
  gpsServiceRunning: boolean | null;
  locationEnabled: boolean | null;
  preciseLocationGranted: boolean | null;
  backgroundLocationGranted: boolean | null;
  accuracyMeters: number | null;
  connection: 'WIFI' | 'DATOS_MOVILES' | 'OTRA' | null;
  pendingPositions: number | null;
  storageFreeBytes: number | null;
  storageTotalBytes: number | null;
  appVersionName: string | null;
  appVersionCode: number | null;
}

export interface DeviceActivity {
  /** `to` null = asignación vigente. */
  assignments: Array<{ plate: string; from: string; to: string | null; assignedBy: string | null }>;
  notices: Array<{ state: MobileLocationNotice['state']; plate: string | null; observedAt: string }>;
}

export interface AssignableVehicle {
  id: number;
  providerId: number;
  plate: string;
  active: boolean;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(`${API_BASE_URL}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new Error('No se pudo conectar con la API. Verifica que el servidor esté en línea.');
  }
  if (!response.ok) {
    let detail: string | null = null;
    try {
      const body = (await response.json()) as { message?: unknown };
      detail = typeof body.message === 'string' ? body.message : null;
    } catch {
      detail = null;
    }
    throw new Error(detail ?? `La API respondió con HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

export function fetchMobileDevices(): Promise<MobileDevice[]> {
  return request<MobileDevice[]>('/mobile/devices');
}

export function fetchDeviceActivity(deviceId: string, signal?: AbortSignal): Promise<DeviceActivity> {
  return request<DeviceActivity>(`/mobile/devices/${encodeURIComponent(deviceId)}/activity`, { signal });
}

export function fetchAssignableVehicles(): Promise<AssignableVehicle[]> {
  return request<AssignableVehicle[]>('/orders/vehicles');
}

export function setMobileDeviceActive(deviceId: string, active: boolean): Promise<MobileDevice> {
  return request<MobileDevice>(`/mobile/devices/${encodeURIComponent(deviceId)}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active }),
  });
}

export function setMobileDeviceIdentity(deviceId: string, identity: MobileDeviceIdentity): Promise<MobileDevice> {
  return request<MobileDevice>(`/mobile/devices/${encodeURIComponent(deviceId)}/identity`, {
    method: 'PUT',
    body: JSON.stringify(identity),
  });
}

/** Libera la cuenta para que pueda entrar desde otro celular (quedará vinculada a ese). */
export function releaseAccountLink(account: string): Promise<{ released: true }> {
  return request<{ released: true }>(`/mobile/account-links?account=${encodeURIComponent(account)}`, { method: 'DELETE' });
}

export function assignMobileDevice(deviceId: string, vehicleId: number | null): Promise<MobileDevice> {
  return request<MobileDevice>(`/mobile/devices/${encodeURIComponent(deviceId)}/vehicle`, {
    method: 'PUT',
    body: JSON.stringify({ vehicleId }),
  });
}

export type LiveTrackPoint = [number, number, number];

export interface LiveTrack {
  vehicleId: number;
  plate: string;
  last: { latitude: number; longitude: number; time: string; speedKmh: number | null } | null;
  trail: LiveTrackPoint[];
  /** Recorrido ajustado a calles (OSRM). Null mientras se calcula. */
  road: Array<{ coordinates: [number, number][]; kind: 'matched' | 'estimated' }> | null;
  /** true = ruta provisional; el ajuste a calles aún no termina. */
  roadPending?: boolean;
}

export interface TrackComparison {
  phoneKm: number;
  truckKm: number;
  pairedSamples: number;
  averageSeparationM: number | null;
  maxSeparationM: number | null;
  togetherPct: number | null;
  /** % del viaje del camión con el celular a bordo; null si el camión no salió. */
  travelTogetherPct?: number | null;
  currentSeparationM: number | null;
}

export interface MobileLiveDevice {
  deviceId: string;
  model: string | null;
  lastUser: string | null;
  lastSeenAt: string;
  /** Camión asignado en Celulares GPS (puede diferir del comparado). */
  assignedVehicleId: number | null;
  assignedPlate: string | null;
  phone: LiveTrack | null;
  /** Camión con el que se compara; null = solo el celular. */
  truck: LiveTrack | null;
  comparison: TrackComparison | null;
  phoneKm: number;
  stops: Record<string, number>;
  /** Texto propio en el mapa y si la posición es antigua (última conocida, no en vivo). */
  mapLabel?: string;
  stale?: boolean;
  stopList: Array<{ latitude: number; longitude: number; type: string; start: string | null; durationSeconds: number | null; place: string | null }>;
}

export interface MobileLiveResult {
  from: string;
  to: string;
  devices: MobileLiveDevice[];
}

/**
 * Recorrido de los celulares y sus camiones. Sin rango: hoy desde las 00:00 de
 * Lima. Con rango: ese periodo (máximo 3 días).
 */
export function fetchMobileLive(
  signal?: AbortSignal,
  range?: { from: Date; to: Date },
  options: {
    deviceId?: string;
    /** Camión con el que se compara (null = solo celular), sin cambiar la asignación. */
    vehicleId?: number | null;
    /** false = responder sin esperar el ajuste a calles. */
    roads?: boolean;
  } = {},
): Promise<MobileLiveResult> {
  const params = new URLSearchParams();
  if (range) {
    params.set('from', range.from.toISOString());
    params.set('to', range.to.toISOString());
  }
  if (options.deviceId) params.set('deviceId', options.deviceId);
  if (options.vehicleId !== undefined) params.set('vehicleId', String(options.vehicleId ?? 'none'));
  if (options.roads === false) params.set('roads', '0');
  const query = params.toString();
  return request<MobileLiveResult>(`/mobile/live${query ? `?${query}` : ''}`, { signal });
}

export interface PhoneCompanion {
  deviceId: string;
  assignedPlate: string | null;
  status: 'CON_ASIGNADO' | 'OTRO_CAMION' | 'SE_QUEDO' | 'SEPARADO' | 'SIN_EVIDENCIA';
  vehicleId: number | null;
  plate: string | null;
  matchPct: number | null;
  separatedAt: string | null;
}

/** Camión con el que viaja realmente cada celular, según el GPS de ambos. */
export function fetchPhoneCompanions(range: { from: Date; to: Date }, signal?: AbortSignal): Promise<PhoneCompanion[]> {
  const params = new URLSearchParams({ from: range.from.toISOString(), to: range.to.toISOString() });
  return request<PhoneCompanion[]>(`/mobile/companions?${params}`, { signal });
}

/** Día completo en hora de Lima (UTC-5) para una fecha AAAA-MM-DD; hoy termina ahora. */
export function limaDayRange(date: string): { from: Date; to: Date } {
  const from = new Date(`${date}T00:00:00-05:00`);
  const end = new Date(from.getTime() + 24 * 60 * 60 * 1000 - 1);
  const now = new Date();
  return { from, to: end.getTime() > now.getTime() ? now : end };
}

export type GoogleAccountStatus = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
export type GoogleAccountRole = 'CONDUCTOR' | 'SUPERVISOR' | 'ADMIN';

/** Cuenta de Google que pidió entrar a la app (separada de los usuarios del ERP). */
export interface GoogleAccount {
  id: number;
  email: string;
  name: string | null;
  status: GoogleAccountStatus;
  /** Rol con el que entra a la app; se elige al aprobar. */
  role: GoogleAccountRole;
  deviceId: string | null;
  deviceModel: string | null;
  plate: string | null;
  requestedAt: string;
  lastAttemptAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export function fetchGoogleAccounts(): Promise<GoogleAccount[]> {
  return request<GoogleAccount[]>('/mobile/google-accounts');
}

export function setGoogleAccountStatus(
  id: number,
  status: GoogleAccountStatus,
  role?: GoogleAccountRole,
): Promise<GoogleAccount> {
  return request<GoogleAccount>(`/mobile/google-accounts/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify(role ? { status, role } : { status }),
  });
}
