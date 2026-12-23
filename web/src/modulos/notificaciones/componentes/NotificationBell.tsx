import { toggleNotifications, useFleetNotifications } from '../hooks/fleet-notifications.store';
import './notifications.scss';

/** Campana del menú: abre y cierra el panel de notificaciones. */
export function NotificationBell({ label = false }: { label?: boolean }) {
  const { unread, muted, sound, rings, open } = useFleetNotifications();
  return (
    <button type="button" className={`notifications-bell ${label ? 'has-label' : ''}`}
      aria-label={unread ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}
      aria-expanded={open} data-pr-tooltip={label || open ? undefined : 'Notificaciones'} onClick={toggleNotifications}>
      {/* La clave cambia con cada novedad: la campana vuelve a moverse */}
      <i key={`campana-${rings}`} className={`pi ${muted && !sound ? 'pi-bell-slash' : 'pi-bell'} ${unread ? 'is-ringing' : ''}`}
        aria-hidden="true" />
      {label && <span>Notificaciones</span>}
      {unread > 0 && <b key={`conteo-${unread}`}>{unread > 9 ? '9+' : unread}</b>}
    </button>
  );
}
