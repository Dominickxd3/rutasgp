import { useSyncExternalStore } from 'react';

import type { MobileDevice, MobileLiveResult } from '../servicios/mobile-devices.service';
import { formatDay, formatClock } from '../utilidades/device-format';
import { hasRecentGps } from '../utilidades/device-status';

/** Celular abierto en Celulares GPS: el mapa dibuja su última posición, con su fecha si es antigua. */
interface FocusedDevice { plate: string | null; overlay: MobileLiveResult | null }

let state: FocusedDevice | null = null;
let key = '';
const listeners = new Set<() => void>();

function publish(next: FocusedDevice | null, nextKey: string): void {
  if (key === nextKey) return;
  state = next;
  key = nextKey;
  listeners.forEach((listener) => listener());
}

function build(device: MobileDevice, now: number): FocusedDevice {
  const { lastPosition, lastGpsAt } = device;
  if (!lastPosition || !lastGpsAt) return { plate: device.plate, overlay: null };
  const stale = !hasRecentGps(device, now);
  const name = device.plate ? `Celular · ${device.plate}` : 'Celular sin asignar';
  return {
    plate: device.plate,
    overlay: {
      from: lastGpsAt,
      to: lastGpsAt,
      devices: [{
        deviceId: device.deviceId, model: device.model, lastUser: device.lastUser, lastSeenAt: device.lastSeenAt,
        assignedVehicleId: device.vehicleId, assignedPlate: device.plate,
        phone: { vehicleId: 0, plate: '', last: { ...lastPosition, time: lastGpsAt, speedKmh: null }, trail: [], road: null },
        truck: null, comparison: null, phoneKm: 0, stops: {}, stopList: [],
        mapLabel: stale ? `${name} · última posición ${formatDay(lastGpsAt)}, ${formatClock(lastGpsAt)}` : name,
        stale,
      }],
    },
  };
}

export const focusedDevice = {
  set: (device: MobileDevice | null, now = 0) => {
    if (!device) { publish(null, ''); return; }
    const next = build(device, now);
    // Solo se avisa al mapa si algo cambió: la lista se refresca cada 30 s
    publish(next, JSON.stringify([device.deviceId, next]));
  },
};

export function useFocusedDevice(): FocusedDevice | null {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => state,
  );
}
