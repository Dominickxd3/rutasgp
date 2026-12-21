import type { MobileDevice } from '../servicios/mobile-devices.service';
import { CONDITION, deviceCondition } from '../utilidades/device-status';

/** Funcionamiento del equipo: punto de color y texto (el color nunca va solo). */
export function DeviceStatus({ device, now }: { device: MobileDevice; now: number }) {
  const { label, tone } = CONDITION[deviceCondition(device, now)];
  return <span className={`celulares__status is-${tone}`}>{label}</span>;
}
