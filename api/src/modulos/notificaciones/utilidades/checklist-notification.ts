import type { FleetNotification } from '../tipos/notification.types';

interface Recibida { id: string; date: string; plate: string; inspector: string; findings: number; risks: number; receivedAt: Date }

/** La hora es la de llegada al servidor: un checklist enviado tarde también es una novedad. */
export const checklistNotification = (item: Recibida): FleetNotification => ({
  id: `checklist-${item.id}`,
  kind: item.risks > 0 ? 'checklist-riesgo' : item.findings > 0 ? 'checklist-fallas' : 'checklist',
  unitId: '', plate: item.plate, sede: null, at: item.receivedAt.toISOString(),
  checklist: { id: item.id, date: item.date, inspector: item.inspector, findings: item.findings },
});
