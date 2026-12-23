import type { FleetUnit } from '../../flota/tipos/fleet.types';
import type { UnitPlace } from '../../flota/utilidades/unit-location.utils';
import { communicationState } from '../../flota/utilidades/unit-status.utils';

export type FleetAlertKind = 'salida' | 'retorno' | 'sin-senal' | 'senal' | 'pedido-anulado' | 'checklist' | 'checklist-fallas' | 'checklist-riesgo';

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

/** Qué pasó y el detalle; la placa se muestra aparte. */
export function alertText({ kind, sede, checklist, order }: Pick<FleetAlert, 'kind' | 'sede' | 'checklist' | 'order'>): { title: string; text: string } {
  switch (kind) {
    case 'salida': return { title: 'Salida de sede', text: sede ?? 'Está fuera de la sede.' };
    case 'retorno': return { title: 'Ingreso a sede', text: sede ?? 'Está en la sede.' };
    case 'sin-senal': return { title: 'Sin comunicación GPS', text: 'No se reciben posiciones del vehículo.' };
    case 'senal': return { title: 'Comunicación GPS recuperada', text: 'El vehículo volvió a enviar su posición.' };
    case 'pedido-anulado': return { title: 'Pedido anulado', text: `El pedido ${order?.number ?? ''} se anuló en el ERP y salió de este camión.` };
    case 'checklist': return { title: 'Inspección conforme', text: checklist?.inspector ?? 'Conductor no informado' };
    case 'checklist-fallas':
    case 'checklist-riesgo': {
      const count = checklist?.findings ?? 0;
      return { title: kind === 'checklist-riesgo' ? 'Riesgo inmediato' : 'Inspección con fallas',
        text: `${count} ${count === 1 ? 'falla detectada' : 'fallas detectadas'} · ${checklist?.inspector ?? 'Conductor no informado'}` };
    }
  }
}
