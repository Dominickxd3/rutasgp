import type { MobileDevice } from '../servicios/mobile-devices.service';
import { formatAgo, formatMoment, parseModel } from '../utilidades/device-format';
import { DeviceMenu, type DeviceAction } from './DeviceMenu';
import { DeviceStatus } from './DeviceStatus';

interface Props {
  devices: MobileDevice[];
  now: number;
  saving: boolean;
  onOpen: (device: MobileDevice) => void;
  onAction: (action: DeviceAction, device: MobileDevice) => void;
}

const missing = <span className="celulares__muted">No disponible</span>;

/** Tabla completa: todos los datos de un vistazo, sin mapa. */
export function DevicesTable({ devices, now, saving, onOpen, onAction }: Props) {
  return (
    <div className="celulares-tabla" role="table" aria-label="Celulares GPS">
      <div className="celulares-tabla__row celulares-tabla__row--head" role="row">
        {['Dispositivo', 'Placa', 'Estado', 'Comunicación', 'Posición GPS', 'Usuario', 'Batería', 'Versión'].map((title) => (
          <span key={title} role="columnheader">{title}</span>
        ))}
        <span role="columnheader"><span className="celulares__sr">Acciones</span></span>
      </div>
      {devices.map((device) => {
        const model = parseModel(device.model);
        const battery = device.diagnostics?.batteryPercent ?? null;
        return (
          <div key={device.deviceId} className="celulares-tabla__row" role="row">
            <button type="button" role="cell" className="celulares-tabla__name" onClick={() => onOpen(device)}>
              <strong title={model.name}>{model.name}</strong>
              <small title={device.deviceId}>{model.system ?? 'Sistema desconocido'} · ID {device.deviceId.slice(0, 8)}</small>
            </button>
            <span role="cell" className="celulares-tabla__plate">
              {device.plate ?? <span className="celulares__muted">Sin asignar</span>}
            </span>
            <span role="cell"><DeviceStatus device={device} now={now} /></span>
            <span role="cell" title={formatMoment(device.lastSeenAt)}>{formatAgo(device.lastSeenAt, now)}</span>
            <span role="cell" title={formatMoment(device.lastGpsAt)}>{device.lastGpsAt ? formatAgo(device.lastGpsAt, now) : 'Nunca'}</span>
            <span role="cell" className="celulares-tabla__text" title={device.lastUser ?? undefined}>
              {device.lastUser ?? <span className="celulares__muted">Sin usuario</span>}
            </span>
            <span role="cell" title={battery === null ? undefined : `Medida ${formatAgo(device.diagnostics?.observedAt, now).toLowerCase()}`}>
              {battery === null ? missing : `${battery} %`}
            </span>
            <span role="cell">{device.diagnostics?.appVersionName ?? missing}</span>
            <span role="cell"><DeviceMenu device={device} disabled={saving} onAction={onAction} /></span>
          </div>
        );
      })}
    </div>
  );
}
