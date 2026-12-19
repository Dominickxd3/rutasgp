import { formatTime } from '../../recorridos/utilidades/trips-format.utils';
import type { MobileLiveDevice, MobileLiveResult, PhoneCompanion, TrackComparison } from '../servicios/mobile-devices.service';

/** Los celulares GPS se guardan como vehículos `CEL-xxxxxxxx`: no son camiones. */
export function isPhonePlate(plate: string): boolean {
  return plate.trim().toUpperCase().startsWith('CEL-');
}

/** Nombre del dispositivo (marca y modelo, sin la versión de Android). */
export function deviceName(device: MobileLiveDevice): string {
  return device.model?.replace(/\s*\(Android[^)]*\)\s*$/i, '').trim() || device.phone?.plate || device.deviceId;
}

/** % junto al camión: en viaje si el camión salió; si no, todo el periodo. */
export function togetherLabel(comparison: TrackComparison): { label: string; pct: number } | null {
  if (typeof comparison.travelTogetherPct === 'number') {
    return { label: 'Juntos en ruta', pct: comparison.travelTogetherPct };
  }
  return comparison.togetherPct === null ? null : { label: 'Juntos', pct: comparison.togetherPct };
}

/** Aviso cuando el celular no va con su camión asignado; null si todo está en orden. */
export function companionWarning(companion: PhoneCompanion | undefined): string | null {
  if (!companion) return null;
  const { status, assignedPlate, plate, separatedAt } = companion;
  const time = separatedAt ? formatTime(separatedAt) : '';
  if (status === 'OTRO_CAMION') {
    return assignedPlate
      ? `Viaja con ${plate}, no con su camión asignado ${assignedPlate}.`
      : `Viaja con ${plate}, pero no tiene camión asignado.`;
  }
  if (status === 'SE_QUEDO') return `${assignedPlate} viaja sin este celular desde las ${time}. El celular no se ha movido.`;
  if (status === 'SEPARADO') return `Va por otro lado que ${assignedPlate} desde las ${time}.`;
  return null;
}

export interface VisibleTracks {
  phone: boolean;
  truck: boolean;
}

/** Deja en el mapa solo las líneas marcadas; las paradas las detecta el celular. */
export function filterTracks(data: MobileLiveResult | null, visible: VisibleTracks): MobileLiveResult | null {
  if (!data || (visible.phone && visible.truck)) return data;
  return {
    ...data,
    devices: data.devices.map((device) => ({
      ...device,
      phone: visible.phone ? device.phone : null,
      stopList: visible.phone ? device.stopList : [],
      truck: visible.truck ? device.truck : null,
    })),
  };
}

/** Puntos para encuadrar ambas rutas y la última posición del celular. */
export function comparisonPoints(device: MobileLiveDevice): [number, number][] {
  const points = [...(device.phone?.road ?? []), ...(device.truck?.road ?? [])]
    .flatMap((part) => part.coordinates);
  const last = device.phone?.last;
  return last ? [...points, [last.longitude, last.latitude]] : points;
}
