import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { askConfirmation, notify, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { setMobileDeviceActive } from '../../celulares/servicios/mobile-devices.service';
import { loadAccounts, replaceAccount } from '../hooks/access-accounts.store';
import { setGoogleAccountStatus, type GoogleAccount, type GoogleAccountRole, type GoogleAccountStatus } from '../servicios/access.service';
import { displayName, formatDate, roleLabel, roleOptions } from '../utilidades/access-format';

interface Props { accounts: GoogleAccount[]; empty: string; onChanged: () => void }

/** Cuentas de Google de la app con las acciones que corresponden a su estado. */
export function AccessAccounts({ accounts, empty, onChanged }: Props) {
  const navigate = useNavigate();
  const [savingId, setSavingId] = useState<number | null>(null);
  // Rol elegido antes de aprobar: se guarda junto con la aprobación
  const [chosen, setChosen] = useState<Record<number, GoogleAccountRole>>({});

  const save = async (account: GoogleAccount, status: GoogleAccountStatus, role: GoogleAccountRole) => {
    const removing = status === 'RECHAZADA' && account.status === 'APROBADA';
    if (removing && !(await askConfirmation({ danger: true, title: '¿Bloquear a esta persona?', confirmLabel: 'Sí, bloquear',
      text: `${account.email} no podrá entrar desde ningún celular y la app se le cerrará en su próximo envío.` }))) return;
    if (status === 'APROBADA' && role === 'ADMIN' && !(account.status === 'APROBADA' && account.role === 'ADMIN')
      && !(await askConfirmation({ title: '¿Dar acceso de Administrador?', confirmLabel: 'Sí, dar acceso',
        text: `${account.email} podrá entrar a esta web, ver y cambiar todo, y aprobar a otras personas.` }))) return;
    setSavingId(account.id);
    try {
      const updated = await setGoogleAccountStatus(account.id, status, role);
      replaceAccount(updated);
      setChosen(({ [account.id]: _done, ...rest }) => rest);
      notifySuccess('Cambio guardado', status === 'RECHAZADA' ? `${updated.email} no puede entrar desde ningún celular.`
        : account.status === 'APROBADA' ? `${updated.email} entrará como ${roleLabel(updated.role)} la próxima vez que ingrese.`
          : `${updated.email} ya puede entrar como ${roleLabel(updated.role)}.`);
      onChanged();
    } catch (error) {
      notify({ tone: 'error', title: 'No se guardó el cambio', text: error instanceof Error ? error.message : undefined });
    } finally {
      setSavingId(null);
    }
  };

  const toggleDevice = async (account: GoogleAccount) => {
    const phone = account.deviceModel ?? 'este celular';
    if (!(await askConfirmation(account.deviceActive
      ? { danger: true, title: '¿Bloquear este celular?', confirmLabel: 'Sí, bloquear',
          text: `Nadie podrá entrar desde ${phone} y se libera el camión que tenga asignado. La persona sí podrá entrar desde otro celular.` }
      : { title: '¿Desbloquear este celular?', confirmLabel: 'Sí, desbloquear',
          text: `Se podrá volver a entrar desde ${phone}. El camión no vuelve solo: asígnalo de nuevo en Celulares GPS.` }))) return;
    setSavingId(account.id);
    try {
      const updated = await setMobileDeviceActive(account.deviceId!, !account.deviceActive);
      notifySuccess(updated.active ? 'Celular desbloqueado' : 'Celular bloqueado');
      await loadAccounts();
      onChanged();
    } catch (error) {
      notify({ tone: 'error', title: 'No se guardó el cambio', text: error instanceof Error ? error.message : undefined });
    } finally {
      setSavingId(null);
    }
  };

  if (!accounts.length) return <p className="celulares__empty">{empty}</p>;

  return (
    <ul className="accesos__list" aria-label="Cuentas">
      {accounts.map((account) => {
        const busy = savingId !== null;
        const role = chosen[account.id] ?? account.role;
        const approved = account.status === 'APROBADA';
        return (
          <li key={account.id} className="accesos__row">
            <div className="accesos__who">
              <strong title={displayName(account.name, account.email)}>{displayName(account.name, account.email)}</strong>
              {account.name && <span title={account.email}>{account.email}</span>}
              {approved && <em className="accesos__tag is-ok">Persona permitida</em>}
              {account.status === 'RECHAZADA' && <em className="accesos__tag is-bad">Persona bloqueada</em>}
            </div>
            <div className="accesos__phone">
              <span title={account.deviceModel ?? undefined}>{account.deviceModel ?? 'Celular no informado'}</span>
              {account.deviceId ? (
                <button type="button" className="celulares__link"
                  onClick={() => navigate(`/monitoreo/celulares?celular=${encodeURIComponent(account.deviceId!)}`)}>
                  {account.plate ? `Camión ${account.plate}` : 'Sin camión: ver celular'}
                </button>
              ) : <span>Sin camión</span>}
              {account.deviceId && (account.deviceActive
                ? <em className="accesos__tag is-ok">Celular permitido</em>
                : <em className="accesos__tag is-bad">Celular bloqueado</em>)}
            </div>
            <div className="accesos__when">
              <span>Pidió acceso: {formatDate(account.requestedAt)}</span>
              {account.reviewedAt || approved
                ? <span>{approved ? 'Aprobó' : 'Revisó'}: {account.reviewedBy ?? 'no quedó registrado'}{account.reviewedAt && ` · ${formatDate(account.reviewedAt)}`}</span>
                : <span>Último intento: {formatDate(account.lastAttemptAt)}</span>}
            </div>
            <div className="accesos__actions">
              {account.deviceId && (approved || !account.deviceActive) && (
                <button type="button" className="celulares__tool" disabled={busy} onClick={() => void toggleDevice(account)}>
                  {account.deviceActive ? 'Bloquear celular' : 'Desbloquear celular'}</button>
              )}
              <select value={role} disabled={busy} aria-label={`Rol de ${account.email}`}
                onChange={(event) => {
                  const next = event.target.value as GoogleAccountRole;
                  if (approved) void save(account, 'APROBADA', next);
                  else setChosen((current) => ({ ...current, [account.id]: next }));
                }}>
                {roleOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {!approved && (
                <button type="button" className="celulares__primary" disabled={busy}
                  onClick={() => void save(account, 'APROBADA', role)}>{savingId === account.id ? 'Guardando…' : account.status === 'RECHAZADA' ? 'Desbloquear persona' : 'Aprobar'}</button>
              )}
              {account.status !== 'RECHAZADA' && (
                <button type="button" className="celulares__tool is-danger" disabled={busy}
                  onClick={() => void save(account, 'RECHAZADA', account.role)}>{approved ? 'Bloquear persona' : 'Rechazar'}</button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
