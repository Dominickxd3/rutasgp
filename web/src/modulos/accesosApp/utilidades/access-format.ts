import type { AccessAction, AccessEvent, GoogleAccount, GoogleAccountRole, WebAccess } from '../servicios/access.service';

export const roleOptions: Array<{ label: string; value: GoogleAccountRole }> = [
  { label: 'Conductor / Auxiliar', value: 'CONDUCTOR' },
  { label: 'Supervisor', value: 'SUPERVISOR' },
  { label: 'Administrador', value: 'ADMIN' },
];

export const roleLabel = (role: string | null) => roleOptions.find((option) => option.value === role)?.label ?? role ?? '';

export const webOptions: Array<{ label: string; value: WebAccess }> = [
  { label: 'Sin acceso', value: 'NO' },
  { label: 'Solo consulta', value: 'CONSULTA' },
  { label: 'Administrador', value: 'ADMIN' },
];
export const webLabel = (access: string) => webOptions.find((option) => option.value === access)?.label ?? access;

/** Lo que se propone al aprobar: quien pidió entrar a la web, empieza solo mirando. */
export const suggestedWebAccess = (account: Pick<GoogleAccount, 'status' | 'origin' | 'webAccess'>): WebAccess =>
  (account.status === 'PENDIENTE' && account.origin === 'WEB' && account.webAccess === 'NO' ? 'CONSULTA' : account.webAccess);

export type EventTone = 'ok' | 'bad' | 'wait' | 'plain';
/** `tag` va en la tabla y `title` en el detalle. */
export const actionInfo: Record<AccessAction, { tag: string; title: string; icon: string; tone: EventTone }> = {
  SOLICITUD: { tag: 'Solicitud', title: 'Solicitud de acceso', icon: 'pi-clock', tone: 'wait' },
  APROBADA: { tag: 'Aprobado', title: 'Acceso aprobado', icon: 'pi-check-circle', tone: 'ok' },
  RECHAZADA: { tag: 'Persona bloqueada', title: 'Persona rechazada o bloqueada', icon: 'pi-times-circle', tone: 'bad' },
  PENDIENTE: { tag: 'Persona desbloqueada', title: 'Persona desbloqueada: volvió a Solicitudes', icon: 'pi-undo', tone: 'wait' },
  ROL: { tag: 'Cambio de permisos', title: 'Cambio de permisos', icon: 'pi-user-edit', tone: 'plain' },
  LIBERADA: { tag: 'Cuenta liberada', title: 'Cuenta liberada de su celular', icon: 'pi-mobile', tone: 'plain' },
  INGRESO: { tag: 'Ingreso', title: 'Ingreso', icon: 'pi-sign-in', tone: 'ok' },
  SALIDA: { tag: 'Salida', title: 'Salida', icon: 'pi-sign-out', tone: 'plain' },
  INGRESO_RECHAZADO: { tag: 'Ingreso rechazado', title: 'Ingreso rechazado', icon: 'pi-ban', tone: 'bad' },
  CELULAR_RETIRADO: { tag: 'Celular bloqueado', title: 'Celular bloqueado', icon: 'pi-ban', tone: 'bad' },
  CELULAR_REACTIVADO: { tag: 'Celular desbloqueado', title: 'Celular desbloqueado', icon: 'pi-mobile', tone: 'ok' },
};

const byPerson: AccessAction[] = ['SOLICITUD', 'INGRESO', 'INGRESO_RECHAZADO', 'SALIDA'];
/** Quién lo hizo. Las decisiones antiguas no guardaban autor: se dice, no se supone. */
export const eventAuthor = (event: AccessEvent) =>
  event.by ?? (byPerson.includes(event.action) ? (event.origin === 'WEB' ? 'Desde la web' : 'Desde la app') : 'No quedó registrado');

/** Equipo desde el que se hizo; en la web no hay celular que mostrar. */
export const noDevice = (event: Pick<AccessEvent, 'origin'>) =>
  (event.origin === 'WEB' ? 'Navegador web' : 'Dispositivo no informado');

export type AuditFilter = 'todos' | 'solicitudes' | 'aprobaciones' | 'retiros' | 'ingresos';
const filterActions: Record<Exclude<AuditFilter, 'todos'>, AccessAction[]> = {
  solicitudes: ['SOLICITUD', 'PENDIENTE'],
  aprobaciones: ['APROBADA', 'ROL', 'CELULAR_REACTIVADO'],
  retiros: ['RECHAZADA', 'LIBERADA', 'CELULAR_RETIRADO'],
  ingresos: ['INGRESO', 'INGRESO_RECHAZADO', 'SALIDA'],
};

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const matches = (query: string, ...values: Array<string | null>) =>
  values.some((value) => value && plain(value).includes(plain(query.trim())));

export function filterEvents(events: AccessEvent[], filter: AuditFilter, query: string): AccessEvent[] {
  return events.filter((event) => (filter === 'todos' || filterActions[filter].includes(event.action))
    && (!query.trim() || matches(query, event.account, event.name, event.by, event.deviceModel, event.ip,
      event.origin === 'WEB' ? 'web' : event.origin === 'APP' ? 'app' : null, actionInfo[event.action].tag, actionInfo[event.action].title)));
}

/** Nombre para mostrar: Google lo entrega como lo escribió la persona («Ana núñez»). */
export const displayName = (name: string | null, account: string | null) =>
  name?.trim().replace(/(^|\s)\p{Ll}/gu, (start) => start.toUpperCase()) || account || 'Sin cuenta vinculada';

export const initials = (name: string) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join('');

const LIMA = 'America/Lima';
const dateFormat = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: LIMA });
const clockFormat = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: LIMA });
const monthFormat = new Intl.DateTimeFormat('es-PE', { month: 'long', timeZone: LIMA });
const yearFormat = new Intl.DateTimeFormat('es-PE', { year: 'numeric', timeZone: LIMA });

/** «11/12/2026 · 17:08» */
export const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} · ${clockFormat.format(new Date(iso))}`;

function monthOf(iso: string): string {
  const date = new Date(iso);
  const month = monthFormat.format(date);
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} de ${yearFormat.format(date)}`;
}
/** Meses que abarca la lista (del más reciente al más antiguo): «Diciembre de 2026». */
export function periodOf(events: AccessEvent[]): string {
  if (!events.length) return '';
  const last = monthOf(events[0]!.at);
  const first = monthOf(events[events.length - 1]!.at);
  return first === last ? last : `${first} a ${last}`;
}

/** El servidor anota el rol con su código («Rol anterior: CONDUCTOR»). */
export const detailText = (detail: string) => detail
  .replace(/\b(NO|CONSULTA)\b/g, (access) => webLabel(access))
  .replace(/\b(CONDUCTOR|SUPERVISOR|ADMIN)\b/g, (role) => roleLabel(role));
