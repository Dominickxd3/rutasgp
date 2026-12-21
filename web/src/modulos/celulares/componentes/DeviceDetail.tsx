import type { ApkVersion } from '../hooks/useApkVersion';
import { useDeviceActivity } from '../hooks/useDeviceActivity';
import type { MobileDevice } from '../servicios/mobile-devices.service';
import { formatAgo, formatMoment, parseModel } from '../utilidades/device-format';
import { deviceAttention, deviceCondition, hasRecentContact, hasRecentGps } from '../utilidades/device-status';
import { deviceTimeline } from '../utilidades/device-timeline';
import { DeviceDiagnostics } from './DeviceDiagnostics';
import { DeviceMenu, type DeviceAction } from './DeviceMenu';
import { DeviceStatus } from './DeviceStatus';
import { TimelineList } from './TimelineList';
import './celular-ficha.scss';

const RECENT = 3;

interface Props {
  device: MobileDevice;
  now: number;
  saving: boolean;
  latestApk: ApkVersion | null;
  onBack: () => void;
  onAction: (action: DeviceAction, device: MobileDevice) => void;
  onLocate: () => void;
}

/** Ficha de un celular: qué le pasa, a qué vehículo acompaña, sus datos y su diagnóstico. */
export function DeviceDetail({ device, now, saving, latestApk, onBack, onAction, onLocate }: Props) {
  const model = parseModel(device.model);
  const attention = deviceAttention(device, now);
  const severe = deviceCondition(device, now) !== 'gps_desactualizado';
  const { activity, error } = useDeviceActivity(device.deviceId, String(device.vehicleId));
  const timeline = activity ? deviceTimeline(activity) : null;
  const accounts = device.linkedAccounts ?? [];
  const recentGps = hasRecentGps(device, now);
  const none = <span className="celulares__muted">Sin registrar</span>;
  const unknown = <span className="celulares__muted">No disponible</span>;

  return (
    <section className="celular-ficha" aria-labelledby="celular-titulo">
      <div className="celular-ficha__top">
        <button type="button" className="celular-ficha__back" onClick={onBack}>
          <i className="pi pi-arrow-left" aria-hidden="true" /> Dispositivos
        </button>
        <DeviceMenu device={device} disabled={saving} onAction={onAction} />
      </div>

      <header className="celular-ficha__head">
        <h2 id="celular-titulo">{device.plate ?? model.name}</h2>
        <p>{device.plate ? model.name : 'Sin vehículo asignado'}</p>
        <DeviceStatus device={device} now={now} />
      </header>

      {attention && (
        <div className={`celular-ficha__attention ${severe ? 'is-bad' : ''}`} role="note">
          <i className="pi pi-exclamation-triangle" aria-hidden="true" />
          <div><strong>Requiere atención: {attention.title}</strong><p>{attention.text}</p></div>
        </div>
      )}

      <dl className="celular-ficha__signals">
        <div className={hasRecentContact(device, now) ? 'is-ok' : 'is-bad'}>
          <dt><i className="pi pi-wifi" aria-hidden="true" /> Última comunicación</dt>
          <dd>{formatAgo(device.lastSeenAt, now)}<small>{formatMoment(device.lastSeenAt)}</small></dd>
        </div>
        <div className={recentGps ? 'is-ok' : 'is-warn'}>
          <dt><i className="pi pi-map-marker" aria-hidden="true" /> Última posición GPS</dt>
          <dd>{device.lastGpsAt ? formatAgo(device.lastGpsAt, now) : 'Nunca'}
            {device.lastGpsAt && <small>{formatMoment(device.lastGpsAt)}</small>}</dd>
        </div>
      </dl>

      <section className="celular-ficha__section" aria-labelledby="celular-vehiculo">
        <h3 id="celular-vehiculo">Vehículo asignado</h3>
        <div className="celular-ficha__box">
          <i className="pi pi-truck" aria-hidden="true" />
          <span>
            <strong>{device.plate ?? 'Sin asignar'}</strong>
            {device.plate && device.assignedAt && (
              <small>Desde {formatMoment(device.assignedAt)}{device.assignedBy ? ` · ${device.assignedBy}` : ''}</small>
            )}
          </span>
          {device.active && (
            <button type="button" className="celulares__tool" disabled={saving} onClick={() => onAction('vehicle', device)}>
              {device.plate ? 'Cambiar' : 'Asignar'}
            </button>
          )}
        </div>
      </section>

      <section className="celular-ficha__section" aria-labelledby="celular-equipo">
        <h3 id="celular-equipo">Información del equipo</h3>
        <dl className="celular-ficha__details">
          <div><dt>Fabricante</dt><dd>{model.maker ?? unknown}</dd></div>
          <div><dt>Modelo</dt><dd>{model.model ?? unknown}</dd></div>
          <div><dt>Sistema operativo</dt><dd>{model.system ?? unknown}</dd></div>
          <div><dt>Android ID</dt><dd>{device.deviceId}</dd></div>
          <div><dt>IMEI</dt><dd>{device.identity?.imei ?? none}</dd></div>
          {device.identity?.imei2 && <div><dt>IMEI 2</dt><dd>{device.identity.imei2}</dd></div>}
          <div><dt>Número de serie</dt><dd>{device.identity?.serialNumber ?? none}</dd></div>
          <div><dt>Último usuario</dt><dd>{device.lastUser ?? <span className="celulares__muted">Sin usuario</span>}</dd></div>
          <div><dt>Registrado</dt><dd>{formatMoment(device.firstSeenAt)}</dd></div>
        </dl>
      </section>

      <section className="celular-ficha__section" aria-labelledby="celular-cuenta">
        <h3 id="celular-cuenta">Cuenta Google</h3>
        <div className="celular-ficha__box">
          <i className="pi pi-google" aria-hidden="true" />
          <span>
            {accounts.length ? accounts.map((account) => <strong key={account} title={account}>{account}</strong>)
              : <span className="celulares__muted">Ninguna cuenta vinculada</span>}
          </span>
          <button type="button" className="celulares__tool" disabled={saving} onClick={() => onAction('accounts', device)}>Gestionar</button>
        </div>
      </section>

      <DeviceDiagnostics device={device} now={now} latestApk={latestApk} />

      <section className="celular-ficha__section" aria-labelledby="celular-actividad">
        <div className="celular-ficha__section-head">
          <h3 id="celular-actividad">Última actividad</h3>
          {timeline && timeline.length > 0 && (
            <button type="button" className="celulares__link" onClick={() => onAction('history', device)}>Ver historial</button>
          )}
        </div>
        <TimelineList entries={timeline?.slice(0, RECENT) ?? null} error={error} />
      </section>

      <div className="celular-ficha__actions">
        <button type="button" className="celulares__primary" disabled={!device.lastPosition} onClick={onLocate}>
          <i className="pi pi-map-marker" aria-hidden="true" />
          {!device.lastPosition ? 'Sin posición registrada' : recentGps ? 'Ver ubicación en el mapa' : 'Ver última ubicación'}
        </button>
      </div>
    </section>
  );
}
