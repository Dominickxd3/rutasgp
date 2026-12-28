import type { FleetUnit } from '../../flota/tipos/fleet.types';
import type { UnitPlace } from '../../flota/utilidades/unit-location.utils';
import { communicationState } from '../../flota/utilidades/unit-status.utils';

export type PhoneAlertKind = 'celular-salida' | 'celular-ingreso' | 'celular-sin-senal' | 'celular-senal' | 'celular-gps-apagado'
  | 'celular-sin-permiso' | 'celular-apagado' | 'celular-ubicacion' | 'celular-bateria' | 'celular-detenido';
export type FleetAlertKind = PhoneAlertKind | 'salida' | 'retorno' | 'sin-senal' | 'senal' | 'pedido-anulado' | 'sin-orden' | 'trasbordo-evidencia' | 'trasbordo-pendiente' | 'checklist' | 'checklist-fallas' | 'checklist-riesgo';

export interface FleetAlert {
  kind: FleetAlertKind;
  unitId: string;
  plate: string;
  /** Sede que dejó o a la que llegó. */
  sede: string | null;
  /** Hora del reporte GPS (o de la detección, si se perdió la señal). */
  at: number;
  /** Solo en «pedido-anulado», que siempre viene del servidor. */
  order?: { number: string };
  /** Solo en «sin-orden», que siempre viene del servidor. */
  load?: { since: string; orders: number; status: 'ESPERA' | 'CON_ORDEN' | 'SIN_CARGA'; orderedAt: string | null };
  /** Solo en los avisos «trasbordo-…», que siempre vienen del servidor. */
  transfer?: { to: string | null; orders: number; status: 'FALTA' | 'RESUELTO'; resolvedAt: string | null };
  /** Solo en los avisos de celulares, que siempre vienen del servidor. `last`: último dato que mandó antes de callar. */
  phone?: { deviceId: string; model: string | null; battery?: number; last?: string; moving?: boolean; position?: { latitude: number; longitude: number }; stop?: { from: string; to: string | null; reply?: { status: string; reason: string | null; notes: string | null; skipReason: string | null; foreignClient: string | null } } };
  /** Solo en los avisos de checklist, que siempre vienen del servidor. */
  checklist?: { id: string; date: string; inspector: string; findings: number };
}

interface UnitMemory {
  inSede: boolean;
  sede: string | null;
  /** `callado`: no reporta, pero no se avisó (motor apagado, o ya estaba así al abrir la web). */
  offline: 'no' | 'callado' | 'avisado';
  fecha: string | null;
  /** Reportes seguidos que contradicen `inSede`. */
  changed: number;
}
export type FleetMemory = Map<string, UnitMemory>;

/** Reportes GPS distintos que confirman el cambio: un solo punto desviado no es una salida. */
export const CONFIRMING_REPORTS = 2;

/** Los CEL-xxxx son celulares, no camiones. */
const isTruck = (unit: FleetUnit) => !unit.placa.startsWith('CEL-');

/**
 * Compara la flota con lo que se sabía de cada camión. El primer estado de un camión solo
 * se memoriza: al abrir la web no se avisa de lo que ya estaba pasando.
 */
export function detectFleetAlerts(
  memory: FleetMemory, units: FleetUnit[], places: Map<string, UnitPlace>, now = Date.now(),
): { memory: FleetMemory; alerts: FleetAlert[] } {
  const next: FleetMemory = new Map(memory);
  const alerts: FleetAlert[] = [];

  for (const unit of units.filter(isTruck)) {
    const place = places.get(unit.idUnidad);
    const inSede = place?.kind === 'sede';
    const signal = communicationState(unit.fecha, now);
    const known = memory.get(unit.idUnidad);
    if (!known) {
      next.set(unit.idUnidad, {
        inSede, sede: inSede ? place.name : null, offline: signal === 'offline' ? 'callado' : 'no', fecha: unit.fecha, changed: 0,
      });
      continue;
    }

    const state = { ...known };
    const add = (kind: FleetAlertKind, sede: string | null, at = now) =>
      alerts.push({ kind, unitId: unit.idUnidad, plate: unit.placa, sede, at });

    // Con el motor apagado el GPS deja de reportar por horas: eso no es perder la señal
    if (known.offline === 'no' && signal === 'offline') {
      const active = unit.motorEncendido || unit.velocidad > 0;
      state.offline = active ? 'avisado' : 'callado';
      if (active) add('sin-senal', null);
    }
    // Vuelve a estar en línea recién con la señal al día, para no avisar varias veces en el límite
    if (known.offline !== 'no' && signal === 'online') {
      state.offline = 'no';
      if (known.offline === 'avisado') add('senal', null);
    }

    if (unit.fecha !== known.fecha) {
      state.fecha = unit.fecha;
      state.changed = inSede === known.inSede ? 0 : known.changed + 1;
      if (state.changed >= CONFIRMING_REPORTS) {
        add(inSede ? 'retorno' : 'salida', inSede ? place.name : known.sede);
        state.inSede = inSede;
        state.changed = 0;
      }
      if (inSede) state.sede = place.name;
    }
    next.set(unit.idUnidad, state);
  }
  return { memory: next, alerts };
}

const dayClock = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' });

const hourClock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' });

function stopText(stop: { from: string; to: string | null } | undefined): string {
  if (!stop) return 'Fuera de la sede y de las geocercas de clientes.';
  if (!stop.to) return `Desde las ${hourClock.format(Date.parse(stop.from))}, fuera de la sede y de las geocercas de clientes.`;
  const minutes = Math.round((Date.parse(stop.to) - Date.parse(stop.from)) / 60_000);
  const time = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return `Estuvo detenido ${time}, desde las ${hourClock.format(Date.parse(stop.from))}, fuera de la sede y de las geocercas de clientes.`;
}

/** El aviso queda en el historial: dice si el camión todavía espera o cuándo se resolvió. */
function loadText(load: FleetAlert['load']): string {
  if (!load) return 'Lleva pedidos sin conductor ni auxiliar.';
  const orders = load.orders === 1 ? '1 pedido' : `${load.orders} pedidos`;
  const since = `${orders} desde las ${hourClock.format(Date.parse(load.since))}`;
  if (load.status === 'CON_ORDEN' && load.orderedAt) return `Resuelto: ${since}, su orden se creó el ${dayClock.format(Date.parse(load.orderedAt))}.`;
  if (load.status === 'SIN_CARGA') return `Ya no está pendiente: tuvo ${since} y se le retiraron.`;
  return `Lleva ${since}, sin conductor ni auxiliar. El chofer aún no los recibe en la app.`;
}

function transferText(kind: FleetAlertKind, transfer: FleetAlert['transfer']): string {
  if (!transfer) return '';
  const orders = transfer.orders === 1 ? '1 pedido' : `${transfer.orders} pedidos`;
  const missing = kind === 'trasbordo-evidencia' ? `Pasó ${orders} a ${transfer.to ?? 'otro vehículo'} y faltaban sus fotos` : `Volvió a la sede con ${orders} para ${transfer.to ?? 'trasbordo'} y no había ningún trasbordo registrado`;
  return transfer.resolvedAt ? `Resuelto a las ${hourClock.format(Date.parse(transfer.resolvedAt))}: ${missing.charAt(0).toLowerCase()}${missing.slice(1)}.`
    : transfer.status === 'RESUELTO' ? `${missing}. Ya está resuelto.` : `${missing.replace('faltaban', 'faltan').replace('había', 'hay')}.`;
}

const REASONS: Record<string, string> = { TRAFICO_VEHICULAR: 'Tráfico vehicular', FALLA_MECANICA: 'Falla mecánica', OTRO: 'Otro motivo' };
const NOT_ASKED: Record<string, string> = {
  BASE: 'estaba en la base', CLIENTE_DEL_DESPACHO: 'estaba en un cliente de su despacho',
  SIN_DESPACHO: 'no tenía despacho', TODO_ENTREGADO: 'ya había entregado todo',
};

const conPunto = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** Lo que contestó el chofer en una parada larga; null si su app todavía no lo envía. */
export function stopReason({ phone }: Pick<FleetAlert, 'phone'>): string | null {
  const reply = phone?.stop?.reply;
  if (!reply) return null;
  const place = reply.foreignClient ? ` En un cliente que no le toca: ${conPunto(reply.foreignClient)}` : '';
  if (reply.reason) return `Motivo: ${REASONS[reply.reason] ?? reply.reason}${reply.notes ? ` · ${conPunto(reply.notes)}` : '.'}${place}`;
  if (reply.skipReason) return `No se le pidió motivo: ${NOT_ASKED[reply.skipReason] ?? 'no correspondía'}.`;
  return `${reply.status === 'SIN_RESPUESTA' ? 'El chofer no respondió el motivo.' : 'El chofer aún no responde el motivo.'}${place}`;
}

/** Qué pasó y el detalle; la placa se muestra aparte. */
export function alertText({ kind, sede, checklist, order, phone, load, transfer }: Pick<FleetAlert, 'kind' | 'sede' | 'checklist' | 'order' | 'phone' | 'load' | 'transfer'>): { title: string; text: string } {
  switch (kind) {
    case 'salida': return { title: 'Salida de sede', text: sede ?? 'Está fuera de la sede.' };
    case 'retorno': return { title: 'Ingreso a sede', text: sede ?? 'Está en la sede.' };
    case 'sin-senal': return { title: 'Sin comunicación GPS', text: 'No se reciben posiciones del vehículo.' };
    case 'senal': return { title: 'Comunicación GPS recuperada', text: 'El vehículo volvió a enviar su posición.' };
    case 'celular-salida': return { title: 'Celular salió de la sede', text: sede ?? '' };
    case 'celular-ingreso': return { title: 'Celular ingresó a la sede', text: sede ?? '' };
    case 'celular-sin-senal': return { title: phone?.moving ? 'Celular dejó de compartir GPS en ruta' : 'Celular dejó de compartir GPS',
      text: `${phone?.last ? `Último dato: ${dayClock.format(Date.parse(phone.last))}. ` : ''}Puede estar apagado, sin internet o con la app cerrada.` };
    case 'celular-senal': return { title: 'Celular volvió a compartir GPS',
      text: phone?.last ? `No enviaba datos desde ${dayClock.format(Date.parse(phone.last))}.` : 'Ya envía su posición.' };
    case 'celular-gps-apagado': return { title: 'Ubicación apagada en el celular', text: 'La persona desactivó el GPS del equipo.' };
    case 'celular-sin-permiso': return { title: 'Celular sin permiso de ubicación', text: 'La app no puede leer el GPS del equipo.' };
    case 'celular-apagado': return { title: 'Celular apagado o reiniciado', text: 'El equipo avisó que se apagaba.' };
    case 'celular-ubicacion': return { title: 'Ubicación activada en el celular', text: 'El equipo ya puede enviar su posición.' };
    case 'celular-bateria': return { title: 'Celular con batería baja', text: `Le queda ${phone?.battery ?? 0} % y no está cargando.` };
    case 'celular-detenido': return { title: 'Detenido más de 10 minutos', text: stopText(phone?.stop) };
    case 'pedido-anulado': return { title: 'Pedido anulado', text: `El pedido ${order?.number ?? ''} se anuló en el ERP y salió de este camión.` };
    case 'sin-orden': return { title: 'Falta la orden de despacho', text: loadText(load) };
    case 'trasbordo-evidencia': return { title: 'Trasbordo sin evidencia', text: transferText(kind, transfer) };
    case 'trasbordo-pendiente': return { title: 'Trasbordo sin registrar', text: transferText(kind, transfer) };
    case 'checklist': return { title: 'Inspección conforme', text: checklist?.inspector ?? 'Conductor no informado' };
    case 'checklist-fallas':
    case 'checklist-riesgo': {
      const count = checklist?.findings ?? 0;
      return { title: kind === 'checklist-riesgo' ? 'Riesgo inmediato' : 'Inspección con fallas',
        text: `${count} ${count === 1 ? 'falla detectada' : 'fallas detectadas'} · ${checklist?.inspector ?? 'Conductor no informado'}` };
    }
  }
}
