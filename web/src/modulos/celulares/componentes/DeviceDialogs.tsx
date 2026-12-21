import { useState, type FormEvent, type ReactNode } from 'react';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';

import { useDeviceActivity } from '../hooks/useDeviceActivity';
import type { AssignableVehicle, MobileDevice, MobileDeviceIdentity } from '../servicios/mobile-devices.service';
import { formatMoment, parseModel } from '../utilidades/device-format';
import { deviceTimeline } from '../utilidades/device-timeline';
import { TimelineList } from './TimelineList';
import './celular-ficha.scss';

export type DeviceDialog = 'vehicle' | 'identity' | 'accounts' | 'history';

interface Props {
  dialog: DeviceDialog;
  device: MobileDevice;
  devices: MobileDevice[];
  vehicles: AssignableVehicle[];
  saving: boolean;
  onClose: () => void;
  onAssign: (device: MobileDevice, vehicleId: number) => Promise<boolean>;
  onSaveIdentity: (device: MobileDevice, identity: MobileDeviceIdentity) => Promise<boolean>;
  onReleaseAccount: (account: string) => Promise<boolean>;
  onOpenAccounts: () => void;
}

const TITLE: Record<DeviceDialog, string> = {
  vehicle: 'Vehículo asignado', identity: 'Editar información', accounts: 'Cuenta Google', history: 'Historial de asignaciones',
};

/** Ventanas de edición de un celular. Se montan al abrir, así que empiezan con los datos actuales. */
export function DeviceDialogs({ dialog, device, saving, onClose, ...props }: Props) {
  const { name } = parseModel(device.model);
  return (
    <Dialog visible header={TITLE[dialog]} onHide={onClose} closable={!saving} closeOnEscape={!saving} draggable={false}
      style={{ width: 'min(460px, 94vw)' }} className="celular-dialog">
      <p className="celular-dialog__device">
        <i className="pi pi-mobile" aria-hidden="true" /> {device.plate ? `${device.plate} · ${name}` : name}
      </p>
      {dialog === 'vehicle' && <VehicleForm device={device} saving={saving} onClose={onClose} {...props} />}
      {dialog === 'identity' && <IdentityForm device={device} saving={saving} onClose={onClose} {...props} />}
      {dialog === 'accounts' && <Accounts device={device} saving={saving} {...props} />}
      {dialog === 'history' && <History device={device} />}
    </Dialog>
  );
}

function FormShell({ children, canSave, label, saving, onClose, onSubmit }: {
  children: ReactNode; canSave: boolean; label: string; saving: boolean; onClose: () => void; onSubmit: () => void;
}) {
  const submit = (event: FormEvent) => { event.preventDefault(); if (canSave && !saving) onSubmit(); };
  return (
    <form className="celular-dialog__form" onSubmit={submit}>
      {children}
      <div className="celular-dialog__foot">
        <button type="button" className="celulares__tool" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="celulares__primary" disabled={!canSave || saving}>{saving ? 'Guardando…' : label}</button>
      </div>
    </form>
  );
}

function VehicleForm({ device, devices, vehicles, saving, onClose, onAssign }:
Pick<Props, 'device' | 'devices' | 'vehicles' | 'saving' | 'onClose' | 'onAssign'>) {
  const [vehicleId, setVehicleId] = useState<number | null>(device.vehicleId);
  const other = vehicleId === null ? undefined
    : devices.find((item) => item.active && item.deviceId !== device.deviceId && item.vehicleId === vehicleId);
  return (
    <FormShell canSave={vehicleId !== null && vehicleId !== device.vehicleId} saving={saving} onClose={onClose}
      label={device.plate ? 'Cambiar vehículo' : 'Asignar vehículo'}
      onSubmit={() => { if (vehicleId !== null) void onAssign(device, vehicleId).then((saved) => { if (saved) onClose(); }); }}>
      <label htmlFor="celular-vehiculo-elegido">Vehículo que acompaña</label>
      <Dropdown inputId="celular-vehiculo-elegido" value={vehicleId} filter placeholder="Elegir vehículo"
        options={vehicles.map((vehicle) => ({ label: vehicle.plate, value: vehicle.id }))}
        emptyFilterMessage="Ningún vehículo con esa placa" emptyMessage="No hay vehículos disponibles"
        filterPlaceholder="Buscar placa" onChange={(event) => setVehicleId(event.value as number)} />
      {other && (
        <p className="celular-dialog__note is-warn">
          {other.plate} ya está asignado a otro celular: {parseModel(other.model).name}.
        </p>
      )}
      <p className="celular-dialog__note">La app toma el cambio cuando el celular tiene señal.</p>
    </FormShell>
  );
}

function IdentityForm({ device, saving, onClose, onSaveIdentity }: Pick<Props, 'device' | 'saving' | 'onClose' | 'onSaveIdentity'>) {
  const [draft, setDraft] = useState({
    imei: device.identity?.imei ?? '', imei2: device.identity?.imei2 ?? '', serialNumber: device.identity?.serialNumber ?? '',
  });
  const field = (id: keyof typeof draft, label: string, placeholder: string, numeric: boolean, maxLength: number) => (
    <label>{label}
      <input value={draft[id]} placeholder={placeholder} maxLength={maxLength} inputMode={numeric ? 'numeric' : undefined}
        onChange={(event) => setDraft((current) => ({ ...current, [id]: event.target.value }))} />
    </label>
  );
  const save = () => onSaveIdentity(device, {
    imei: draft.imei.trim() || null, imei2: draft.imei2.trim() || null, serialNumber: draft.serialNumber.trim() || null,
  }).then((saved) => { if (saved) onClose(); });
  return (
    <FormShell canSave label="Guardar" saving={saving} onClose={onClose} onSubmit={() => void save()}>
      {field('imei', 'IMEI', '15 dígitos', true, 20)}
      {field('imei2', 'IMEI 2 (opcional)', 'Solo si es doble SIM', true, 20)}
      {field('serialNumber', 'Número de serie', '', false, 40)}
      <p className="celular-dialog__note">En el celular marque *#06# para ver el IMEI.</p>
    </FormShell>
  );
}

function Accounts({ device, saving, onReleaseAccount, onOpenAccounts }:
Pick<Props, 'device' | 'saving' | 'onReleaseAccount' | 'onOpenAccounts'>) {
  const accounts = device.linkedAccounts ?? [];
  return (
    <div className="celular-dialog__form">
      {accounts.length === 0 ? <p className="celulares__muted">Este celular no tiene ninguna cuenta vinculada.</p> : (
        <ul className="celular-dialog__accounts">
          {accounts.map((account) => (
            <li key={account}>
              <span title={account}>{account}</span>
              <button type="button" className="celulares__tool is-danger" disabled={saving}
                aria-label={`Liberar la cuenta ${account} de este celular`} onClick={() => void onReleaseAccount(account)}>Liberar</button>
            </li>
          ))}
        </ul>
      )}
      <p className="celular-dialog__note">Una cuenta liberada puede entrar desde otro celular y queda registrada en ese.</p>
      <div className="celular-dialog__foot">
        <button type="button" className="celulares__tool" onClick={onOpenAccounts}>Ver todas las cuentas</button>
      </div>
    </div>
  );
}

function History({ device }: { device: MobileDevice }) {
  const { activity, error } = useDeviceActivity(device.deviceId, String(device.vehicleId));
  return (
    <div className="celular-dialog__history">
      <h4>Vehículos</h4>
      {activity?.assignments.length === 0 && <p className="celulares__muted">Sin asignaciones registradas.</p>}
      <ul className="celular-ficha__timeline">
        {activity?.assignments.map((item) => (
          <li key={item.from}>
            <i className="pi pi-truck" aria-hidden="true" />
            <span><strong>{item.plate}{item.to ? '' : ' · actual'}</strong>{item.assignedBy && <small>Asignado por {item.assignedBy}</small>}</span>
            <time dateTime={item.from}>{formatMoment(item.from)}{item.to && <><br />hasta {formatMoment(item.to)}</>}</time>
          </li>
        ))}
      </ul>
      <h4>Avisos del celular</h4>
      <TimelineList error={error} entries={activity ? deviceTimeline({ assignments: [], notices: activity.notices }) : null} />
    </div>
  );
}
