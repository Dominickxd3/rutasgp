import type { ChecklistAnswer, ChecklistControl, ChecklistSummary } from '../servicios/checklist.service';

const LIMA_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;

/** Jornada de hoy en Perú (siempre UTC-5), AAAA-MM-DD. */
export const todayInLima = (now: number) => new Date(now - LIMA_MS).toISOString().slice(0, 10);
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** «2026-12-21» → «21/12/2026» */
export const formatDate = (day: string) => day.split('-').reverse().join('/');

const compact = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/-/g, '').toLowerCase();

export type InspectionStatus = 'riesgo' | 'fallas' | 'conforme' | 'pendiente';
export const statusInfo: Record<InspectionStatus, { label: string; tone: string }> = {
  riesgo: { label: 'Riesgo inmediato', tone: 'is-bad' },
  fallas: { label: 'Con fallas', tone: 'is-wait' },
  conforme: { label: 'Conforme', tone: 'is-ok' },
  pendiente: { label: 'Pendiente', tone: '' },
};
const order: InspectionStatus[] = ['riesgo', 'fallas', 'conforme', 'pendiente'];

/** Un vehículo del día. Si se inspeccionó dos veces sale en dos filas: ninguna tapa a la otra. */
export interface FleetRow { plate: string; status: InspectionStatus; inspection: ChecklistSummary | null }

export const statusOf = (item: ChecklistSummary): InspectionStatus => (item.risks > 0 ? 'riesgo' : item.findings > 0 ? 'fallas' : 'conforme');

/** Flota del día: primero lo que necesita atención y al final los que faltan, por placa. */
export function fleetRows(vehicles: string[], inspections: ChecklistSummary[]): FleetRow[] {
  const inspected = new Set(inspections.map((item) => compact(item.plate)));
  return [
    ...inspections.map((item) => ({ plate: item.plate, status: statusOf(item), inspection: item })),
    ...vehicles.filter((plate) => !inspected.has(compact(plate))).map((plate) => ({ plate, status: 'pendiente' as const, inspection: null })),
  ].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.plate.localeCompare(b.plate)
    || (b.inspection?.completedAt ?? '').localeCompare(a.inspection?.completedAt ?? ''));
}

/** Vehículos de la flota con al menos una inspección. */
export function coverage(vehicles: string[], inspections: ChecklistSummary[]): { done: number; percent: number } {
  const inspected = new Set(inspections.map((item) => compact(item.plate)));
  const done = vehicles.filter((plate) => inspected.has(compact(plate))).length;
  // Hacia abajo: 100 % solo cuando no falta ninguno
  return { done, percent: vehicles.length ? Math.floor((done / vehicles.length) * 100) : 0 };
}

export type FleetFilter = 'todos' | 'pendientes' | 'recibidos' | 'fallas';
export function filterRows(rows: FleetRow[], filter: FleetFilter, query = ''): FleetRow[] {
  const text = compact(query.trim());
  return rows.filter((row) => (filter === 'todos' || (filter === 'pendientes') === (row.status === 'pendiente'))
    && (filter !== 'fallas' || row.status === 'riesgo' || row.status === 'fallas')
    && (compact(row.plate).includes(text) || compact(row.inspection?.inspector ?? '').includes(text)));
}

export const answerLabel: Record<ChecklistAnswer, string> = { YES: 'Sí', NO: 'No', NA: 'No aplica', '': 'Sin respuesta' };

export const isFailure = (control: ChecklistControl) => control.answer === 'NO' || control.risk;

/** Lo que requiere atención: primero los riesgos inmediatos y luego las fallas, en el orden de la hoja. */
export const failuresFirst = (controls: ChecklistControl[]) =>
  controls.filter(isFailure).sort((a, b) => Number(b.risk) - Number(a.risk) || a.position - b.position);

/** Controles agrupados por sección, en el orden de la hoja. */
export function bySection(controls: ChecklistControl[]): Array<{ section: string; controls: ChecklistControl[] }> {
  const groups: Array<{ section: string; controls: ChecklistControl[] }> = [];
  for (const control of controls) {
    const last = groups[groups.length - 1];
    if (last?.section === control.section) last.controls.push(control);
    else groups.push({ section: control.section, controls: [control] });
  }
  return groups;
}
