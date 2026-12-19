import { useState } from 'react';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';

import {
  releaseAccountLink,
  setMobileDeviceIdentity,
  type MobileDevice,
  type MobileDeviceIdentity,
} from '../servicios/mobile-devices.service';

interface Props {
  device: MobileDevice;
  disabled: boolean;
  onSaved: (device: MobileDevice, message: string) => void;
  onReleased: (message: string) => void;
  onError: (message: string) => void;
}

const VACIO: MobileDeviceIdentity = { imei: null, imei2: null, serialNumber: null };

/** IMEI y número de serie del celular (se anotan marcando *#06#) y cuentas vinculadas a él. */
export function DeviceIdentityPanel({ device, disabled, onSaved, onReleased, onError }: Props) {
  const identity = device.identity ?? VACIO;
  const accounts = device.linkedAccounts ?? [];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ imei: '', imei2: '', serialNumber: '' });
  const [busy, setBusy] = useState(false);

  const startEdit = () => {
    setDraft({ imei: identity.imei ?? '', imei2: identity.imei2 ?? '', serialNumber: identity.serialNumber ?? '' });
    setEditing(true);
  };

  const save = async () => {
    setBusy(true);
    try {
      const updated = await setMobileDeviceIdentity(device.deviceId, {
        imei: draft.imei.trim() || null,
        imei2: draft.imei2.trim() || null,
        serialNumber: draft.serialNumber.trim() || null,
      });
      setEditing(false);
      onSaved(updated, 'Datos del celular guardados.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudieron guardar los datos del celular.');
    } finally {
      setBusy(false);
    }
  };

  const release = async (account: string) => {
    if (!window.confirm(`¿Liberar ${account}? Podrá entrar desde otro celular y quedará registrada en ese.`)) return;
    setBusy(true);
    try {
      await releaseAccountLink(account);
      onReleased(`${account} quedó libre: ya puede entrar desde otro celular.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo liberar la cuenta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="device-identity">
      {editing ? (
        <form className="device-identity__form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label>
            IMEI
            <InputText value={draft.imei} inputMode="numeric" maxLength={20} placeholder="15 dígitos"
              onChange={(event) => setDraft((current) => ({ ...current, imei: event.target.value }))} />
          </label>
          <label>
            IMEI 2 <span className="device-identity__hint">(opcional)</span>
            <InputText value={draft.imei2} inputMode="numeric" maxLength={20} placeholder="Solo si es doble SIM"
              onChange={(event) => setDraft((current) => ({ ...current, imei2: event.target.value }))} />
          </label>
          <label>
            Número de serie
            <InputText value={draft.serialNumber} maxLength={40}
              onChange={(event) => setDraft((current) => ({ ...current, serialNumber: event.target.value }))} />
          </label>
          <p className="device-identity__hint">En el celular marque *#06# para verlos.</p>
          <div className="device-identity__actions">
            <Button type="submit" label="Guardar" icon="pi pi-check" size="small" loading={busy} />
            <Button type="button" label="Cancelar" text size="small" disabled={busy} onClick={() => setEditing(false)} />
          </div>
        </form>
      ) : (
        <dl className="device-identity__data">
          <dt>IMEI</dt>
          <dd>{identity.imei ?? 'Sin registrar'}{identity.imei2 ? ` · ${identity.imei2}` : ''}</dd>
          <dt>N.º de serie</dt>
          <dd>{identity.serialNumber ?? 'Sin registrar'}</dd>
          <dt>Cuentas</dt>
          <dd>
            {accounts.length === 0 ? 'Ninguna registrada' : (
              <ul className="device-identity__accounts">
                {accounts.map((account) => (
                  <li key={account}>
                    <span>{account}</span>
                    <Button label="Liberar" text size="small" severity="danger" disabled={disabled || busy}
                      aria-label={`Liberar la cuenta ${account} de este celular`}
                      onClick={() => void release(account)} />
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </dl>
      )}
      {!editing && (
        <Button label={identity.imei || identity.serialNumber ? 'Editar IMEI y serie' : 'Registrar IMEI y serie'}
          icon="pi pi-pencil" text size="small" className="device-identity__edit"
          disabled={disabled || busy} onClick={startEdit} />
      )}
    </div>
  );
}
