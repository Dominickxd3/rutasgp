import { useCallback, useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { Message } from 'primereact/message';

import { askConfirmation, notifySuccess } from '../../../compartido/alertas/alerts.store';
import {
  fetchGoogleAccounts,
  setGoogleAccountStatus,
  type GoogleAccount,
  type GoogleAccountRole,
  type GoogleAccountStatus,
} from '../servicios/mobile-devices.service';

const REFRESH_MS = 30_000;

const dateFormat = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});

const statusLabel: Record<GoogleAccountStatus, string> = {
  PENDIENTE: 'Pendiente',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
};

const roleOptions: Array<{ label: string; value: GoogleAccountRole }> = [
  { label: 'Conductor / Auxiliar', value: 'CONDUCTOR' },
  { label: 'Supervisor', value: 'SUPERVISOR' },
  { label: 'Administrador', value: 'ADMIN' },
];

const statusClass: Record<GoogleAccountStatus, string> = {
  PENDIENTE: 'is-pending',
  APROBADA: 'is-assigned',
  RECHAZADA: 'is-rejected',
};

interface Props {
  /** Oculta la lista sin dejar de actualizar el conteo de pendientes. */
  hidden: boolean;
  onPendingChange: (count: number) => void;
  /** Abre la lista de celulares filtrada por ese celular, para asignarle camión. */
  onAssignTruck: (deviceId: string) => void;
}

/**
 * Solicitudes de "Ingresar con Google" de la app. Una cuenta nueva queda
 * pendiente y solo entra a la app cuando se aprueba aquí.
 */
export function GoogleAccountsList({ hidden, onPendingChange, onAssignTruck }: Props) {
  const [accounts, setAccounts] = useState<GoogleAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const list = await fetchGoogleAccounts();
      setAccounts(list);
      onPendingChange(list.filter((account) => account.status === 'PENDIENTE').length);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las cuentas de Google.');
    } finally {
      setLoading(false);
    }
  }, [onPendingChange]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(true), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const change = async (account: GoogleAccount, status: GoogleAccountStatus, role?: GoogleAccountRole) => {
    if (status === 'RECHAZADA' && account.status === 'APROBADA'
        && !(await askConfirmation({ danger: true, title: '¿Quitar el acceso?', confirmLabel: 'Sí, quitar',
          text: `${account.email} ya no podrá entrar y su sesión dejará de renovarse.` }))) return;
    setSavingId(account.id);
    setError(null);
    try {
      const updated = await setGoogleAccountStatus(account.id, status, role);
      setAccounts((current) => {
        const next = current.map((item) => (item.id === updated.id ? updated : item));
        onPendingChange(next.filter((item) => item.status === 'PENDIENTE').length);
        return next;
      });
      const rolTexto = roleOptions.find((option) => option.value === updated.role)?.label ?? updated.role;
      notifySuccess('Cambio guardado', role && status === account.status
        ? `${updated.email} ahora entra como ${rolTexto}. Se aplica la próxima vez que ingrese con Google.`
        : status === 'APROBADA'
        ? `${updated.email} aprobada como ${rolTexto}. Ya puede ingresar con Google.`
        : status === 'RECHAZADA' ? `${updated.email} no tendrá acceso.` : `${updated.email} volvió a pendiente.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
    } finally {
      setSavingId(null);
    }
  };

  if (hidden) return null;

  return (
    <div className="fleet-panel__list" role="list" aria-label="Cuentas de Google">
      {error && <Message severity="error" text={error} className="device-panel__message" />}

      {loading && accounts.length === 0 ? (
        <div className="fleet-panel__loading">
          <i className="pi pi-spin pi-spinner" aria-hidden="true" />
          <span>Cargando cuentas...</span>
        </div>
      ) : accounts.length === 0 ? (
        <div className="fleet-panel__empty">
          <i className="pi pi-google" aria-hidden="true" />
          <span>Nadie ha pedido acceso todavía. Cuando alguien toque "Ingresar con Google" en la app, aparecerá aquí.</span>
        </div>
      ) : (
        accounts.map((account) => (
          <article key={account.id} role="listitem" className="device-card">
            <div className="device-card__top">
              <span className="device-card__code" title={account.email}>{account.email}</span>
              <span className={`device-card__badge ${statusClass[account.status]}`}>{statusLabel[account.status]}</span>
            </div>

            <div className="device-card__meta">
              {account.name && <span><i className="pi pi-user" aria-hidden="true" /> {account.name}</span>}
              <span title={account.deviceId ?? undefined}>
                <i className="pi pi-mobile" aria-hidden="true" /> {account.deviceModel ?? 'Celular'}
                {account.deviceId ? ` · ${account.deviceId.slice(0, 8)}` : ''}
              </span>
              <span><i className="pi pi-truck" aria-hidden="true" /> {account.plate ?? 'Sin camión'}</span>
              <span title="Último intento de ingreso">
                <i className="pi pi-clock" aria-hidden="true" /> {dateFormat.format(new Date(account.lastAttemptAt))}
              </span>
            </div>

            <label className="device-card__role">
              <span>Rol</span>
              <Dropdown value={account.role} options={roleOptions} disabled={savingId !== null}
                aria-label={`Rol de ${account.email} `}
                onChange={async (event) => {
                  const role = event.value as GoogleAccountRole;
                  if (role === account.role) return;
                  if (role === 'ADMIN' && !(await askConfirmation({ title: '¿Dar acceso de Administrador?', confirmLabel: 'Sí, dar acceso',
                    text: `${account.email} podrá entrar a esta web, ver y cambiar todo, y abrir la configuración técnica de la app.` }))) return;
                  void change(account, account.status, role);
                }} />
            </label>

            <div className="device-card__assign">
              {account.status !== 'APROBADA' && (
                <Button label="Aprobar" icon="pi pi-check" size="small"
                  loading={savingId === account.id} disabled={savingId !== null}
                  onClick={() => void change(account, 'APROBADA')} />
              )}
              {account.status !== 'RECHAZADA' && (
                <Button label={account.status === 'APROBADA' ? 'Quitar acceso' : 'Rechazar'} icon="pi pi-times"
                  size="small" severity="danger" text disabled={savingId !== null}
                  onClick={() => void change(account, 'RECHAZADA')} />
              )}
            </div>
            {account.deviceId && (
              <Button label={account.plate ? 'Cambiar camión de este celular' : 'Asignar camión a este celular'}
                icon="pi pi-truck" size="small" text severity="secondary"
                onClick={() => onAssignTruck(account.deviceId!)} />
            )}
          </article>
        ))
      )}
    </div>
  );
}
