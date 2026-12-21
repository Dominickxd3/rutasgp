import type { MobileDevice } from '../servicios/mobile-devices.service';
import { formatAgo, formatMoment, parseModel } from '../utilidades/device-format';
import { DeviceMenu, type DeviceAction } from './DeviceMenu';
import { DeviceStatus } from './DeviceStatus';

interface Props {
  device: MobileDevice;
  now: number;
  saving: boolean;
  onOpen: (device: MobileDevice) => void;
  onAction: (action: DeviceAction, device: MobileDevice) => void;
}

/** Tarjeta compacta: la placa identifica al celular; sin placa, su modelo. */
export function DeviceCard({ device, now, saving, onOpen, onAction }: Props) {
  const { name } = parseModel(device.model);
  return (
    <article className="celular-card" role="listitem">
      <button type="button" className="celular-card__open" onClick={() => onOpen(device)}
        aria-label={`Ver ficha de ${device.plate ?? name}`}>
        <span className="celular-card__icon"><i className="pi pi-mobile" aria-hidden="true" /></span>
        <span className="celular-card__main">
          <strong title={device.plate ?? name}>{device.plate ?? name}</strong>
          <small title={device.deviceId}>{device.plate ? name : `Sin asignar · ID ${device.deviceId.slice(0, 8)}`}</small>
          <DeviceStatus device={device} now={now} />
          <span className="celular-card__times">
            <span title={formatMoment(device.lastSeenAt)}>
              <i className="pi pi-wifi" aria-hidden="true" /><span className="celulares__sr">Última comunicación: </span>
              {formatAgo(device.lastSeenAt, now)}
            </span>
            <span title={formatMoment(device.lastGpsAt)}>
              <i className="pi pi-map-marker" aria-hidden="true" />GPS: {device.lastGpsAt ? formatAgo(device.lastGpsAt, now).toLowerCase() : 'nunca'}
            </span>
          </span>
        </span>
      </button>
      <DeviceMenu device={device} disabled={saving} onAction={onAction} />
    </article>
  );
}
