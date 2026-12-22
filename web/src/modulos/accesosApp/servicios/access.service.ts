import { request } from '../../celulares/servicios/mobile-devices.service';

export type GoogleAccountStatus = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
export type GoogleAccountRole = 'CONDUCTOR' | 'SUPERVISOR' | 'ADMIN';
/** Permiso para esta web, aparte del rol en la app. */
export type WebAccess = 'NO' | 'CONSULTA' | 'ADMIN';
export type AccessOrigin = 'APP' | 'WEB';

/** Cuenta de Google que pidió entrar a la app o a la web (separada de los usuarios del ERP). */
export interface GoogleAccount {
  id: number;
  email: string;
  name: string | null;
  status: GoogleAccountStatus;
  /** Rol con el que entra a la app; se elige al aprobar. */
  role: GoogleAccountRole;
  webAccess: WebAccess;
  /** Desde dónde pidió entrar; null = no consta. */
  origin: AccessOrigin | null;
  deviceId: string | null;
  deviceModel: string | null;
  plate: string | null;
  /** false = el celular fue retirado y no puede usar la app. */
  deviceActive: boolean;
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
  role: GoogleAccountRole,
  webAccess: WebAccess,
): Promise<GoogleAccount> {
  return request<GoogleAccount>(`/mobile/google-accounts/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status, role, webAccess }),
  });
}

export type AccessAction =
  | 'SOLICITUD' | 'APROBADA' | 'RECHAZADA' | 'PENDIENTE' | 'ROL' | 'LIBERADA' | 'INGRESO' | 'INGRESO_RECHAZADO' | 'SALIDA'
  | 'CELULAR_RETIRADO' | 'CELULAR_REACTIVADO';

export interface AccessLocation {
  latitude: number;
  longitude: number;
  /** Margen de error en metros; null si la fuente no lo informa. */
  accuracyM: number | null;
  source: 'NAVEGADOR' | 'GPS_CELULAR';
  at: string;
}

export interface AccessEvent {
  id: number;
  at: string;
  action: AccessAction;
  /** null = celular sin cuenta vinculada. */
  account: string | null;
  name: string | null;
  /** Desde dónde pidió entrar o entró; null = decisión de un administrador o no consta. */
  origin: AccessOrigin | null;
  deviceId: string | null;
  deviceModel: string | null;
  role: string | null;
  detail: string | null;
  /** Administrador que decidió; null si fue la propia persona o no quedó registrado. */
  by: string | null;
  /** null en lo anterior a la auditoría: no se guardaba. */
  ip: string | null;
  /** null = no se compartió o no consta. */
  location: AccessLocation | null;
}

export interface AccessAudit {
  /** false = falta la tabla: solo se ve la solicitud y la última decisión de cada cuenta. */
  recording: boolean;
  events: AccessEvent[];
  total: number;
  nextBefore: number | null;
}

export function fetchAccessAudit(before?: number): Promise<AccessAudit> {
  return request<AccessAudit>(`/mobile/access-audit${before ? `?before=${before}` : ''}`);
}

/** Todos los movimientos de la cuenta (o el celular) de un evento, el más reciente primero. */
export function fetchEventHistory(id: number): Promise<AccessEvent[]> {
  return request<AccessEvent[]>(`/mobile/access-audit/${id}/history`);
}

/** Persona con la web abierta en este momento. */
export interface ConnectedPerson { usuario: string; nombre: string; desde: string; pestanas: number }

export function fetchConnected(): Promise<ConnectedPerson[]> {
  return request<ConnectedPerson[]>('/cambios/conectados');
}
