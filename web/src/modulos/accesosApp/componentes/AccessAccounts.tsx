import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { askConfirmation, notify, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { setMobileDeviceActive } from '../../celulares/servicios/mobile-devices.service';
import { loadAccounts, replaceAccount } from '../hooks/access-accounts.store';
import { setGoogleAccountStatus, type GoogleAccount, type GoogleAccountRole, type GoogleAccountStatus, type WebAccess } from '../servicios/access.service';
import { displayName, formatDate, roleOptions, suggestedWebAccess, webOptions } from '../utilidades/access-format';

interface Props { accounts: GoogleAccount[]; empty: string; onChanged: () => void }

interface Permissions { role: GoogleAccountRole; web: WebAccess }

/** Cuentas de Google con las acciones que corresponden a su estado. */
export function AccessAccounts({ accounts, empty, onChanged }: Props) {
  const navigate = useNavigate();
  const [savingId, setSavingId] = useState<number | null>(null);
  // Permisos elegidos antes de aprobar: se guardan junto con la aprobación
  const [chosen, setChosen] = useState<Record<number, Permissions>>({});

  const save = async (account: GoogleAccount, status: GoogleAccountStatus, { role, web }: Permissions) => {
    const removing = status === 'RECHAZADA' && account.status === 'APROBADA';
    if (removing && !(await askConfirmation({ danger: true, title: '¿Bloquear a esta persona?', confirmLabel: 'Sí, bloquear',
      text: `${account.email} no podrá entrar a la app ni a la web. Si las tiene abiertas, se le cierran.` }))) return;
    if (status === 'APROBADA' && web === 'ADMIN' && !(account.status === 'APROBADA' && account.webAccess === 'ADMIN')
      && !(await askConfirmation({ title: '¿Hacer administrador de la web?', confirmLabel: 'Sí, dar acceso',
        text: `${account.email} podrá entrar a esta web, ver y cambiar todo, y aprobar a otras personas.` }))) return;
    setSavingId(account.id);
    try {
      const updated = await setGoogleAccountStatus(account.id, status, role, web);
      replaceAccount(updated);
      setChosen(({ [account.id]: _done, ...rest }) => rest);
      if (status === 'PENDIENTE') notifySuccess('Persona desbloqueada', `${updated.email} volvió a Solicitudes. No puede entrar hasta que la apruebes.`);
      else notifySuccess('Cambio guardado', status === 'RECHAZADA' ? `${updated.email} no puede entrar a la app ni a la web.`
        : account.status === 'APROBADA' ? `Permisos de ${updated.email} actualizados.` : `${updated.email} ya puede entrar.`);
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
        const current: Permissions = { role: account.role, web: account.webAccess };
        const permissions = chosen[account.id] ?? { role: account.role, web: suggestedWebAccess(account) };
        const choose = (next: Permissions) => {
          if (account.status === 'APROBADA') void save(account, 'APROBADA', next);
          else setChosen((all) => ({ ...all, [account.id]: next }));
        };
        const approved = account.status === 'APROBADA';
        return (
          <li key={account.id} className="accesos__row">
            <div className="accesos__who">
              <strong title={displayName(account.name, account.email)}>{displayName(account.name, account.email)}</strong>
              {account.name && <span title={account.email}>{account.email}</span>}
              {account.status === 'PENDIENTE' && account.origin && (
                <em className="accesos__tag is-wait">{account.origin === 'WEB' ? 'Pide entrar a la web' : 'Pide entrar a la app'}</em>
              )}
              {approved && <em className="accesos__tag is-ok">Persona permitida</em>}
              {account.status === 'RECHAZADA' && <em className="accesos__tag is-bad">Persona bloqueada</em>}
            </div>
            <div className="accesos__phone">
              <span title={account.deviceModel ?? undefined}>{account.deviceModel ?? (account.origin === 'WEB' ? 'Navegador web' : 'Celular no informado')}</span>
              {account.deviceId ? (
                <button type="button" className="celulares__link"
                  onClick={() => navigate(`/monitoreo/celulares?celular=${encodeURIComponent(account.deviceId!)}`)}>
                  {account.plate ? `Camión ${account.plate}` : 'Sin camión: ver celular'}
                </button>
              ) : account.origin !== 'WEB' && <span>Sin camión</span>}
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
              {account.status !== 'RECHAZADA' && <>
              <label>App
                <select value={permissions.role} disabled={busy} aria-label={`Rol en la app de ${account.email}`}
                  onChange={(event) => choose({ ...permissions, role: event.target.value as GoogleAccountRole })}>
                  {roleOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label>Web
                <select value={permissions.web} disabled={busy} aria-label={`Acceso a la web de ${account.email}`}
                  onChange={(event) => choose({ ...permissions, web: event.target.value as WebAccess })}>
                  {webOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              </>}
              {account.status === 'RECHAZADA' && (
                <button type="button" className="celulares__primary" disabled={busy}
                  onClick={() => void save(account, 'PENDIENTE', current)}>{savingId === account.id ? 'Guardando…' : 'Desbloquear persona'}</button>
              )}
              {account.status === 'PENDIENTE' && (
                <button type="button" className="celulares__primary" disabled={busy}
                  onClick={() => void save(account, 'APROBADA', permissions)}>{savingId === account.id ? 'Guardando…' : 'Aprobar'}</button>
              )}
              {account.status !== 'RECHAZADA' && (
                <button type="button" className="celulares__tool is-danger" disabled={busy}
                  onClick={() => void save(account, 'RECHAZADA', current)}>{approved ? 'Bloquear persona' : 'Rechazar'}</button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
