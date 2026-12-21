import type { DeviceActivity } from '../servicios/mobile-devices.service';
import { NOTICE_LABEL } from './device-status';

export interface TimelineEntry { at: string; label: string; detail: string | null; icon: string; warn: boolean }

/** Asignaciones y avisos juntos, del más reciente al más antiguo. */
export function deviceTimeline(activity: DeviceActivity): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  for (const item of activity.assignments) {
    entries.push({ at: item.from, label: `Asignado a ${item.plate}`, detail: item.assignedBy, icon: 'pi-truck', warn: false });
    if (item.to) entries.push({ at: item.to, label: `Dejó de llevar ${item.plate}`, detail: null, icon: 'pi-times', warn: false });
  }
  for (const item of activity.notices) {
    entries.push({
      at: item.observedAt, label: NOTICE_LABEL[item.state] ?? item.state, detail: item.plate, icon: 'pi-map-marker',
      warn: item.state !== 'UBICACION_ACTIVADA',
    });
  }
  return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
