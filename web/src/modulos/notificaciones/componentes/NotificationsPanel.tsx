import { useEffect, useRef, useState } from 'react';

import { dismissAllAlerts } from '../../../compartido/alertas/alerts.store';
import {
  closeNotifications, loadDay, markAllRead, markRead, setMuted, setSound, useFleetNotifications, type FleetNotification,
} from '../hooks/fleet-notifications.store';
import { alertStyle, useShowCancelled, useShowChecklist, useShowLoads, useShowPhone, useShowTransfers, useShowUnit } from '../hooks/useFleetAlerts';
import { alertText, stopReason, type FleetAlertKind } from '../utilidades/fleet-alerts';
import { DAY_MS, groupByDay, limaDayStart, timeAgo } from '../utilidades/notification-dates';
import './notifications.scss';

type Filter = 'todas' | 'sin-leer' | 'alertas' | 'celulares' | 'checklist';
const ALERTS: FleetAlertKind[] = ['sin-senal', 'celular-sin-senal', 'celular-gps-apagado', 'celular-sin-permiso', 'celular-apagado', 'celular-bateria', 'celular-detenido', 'pedido-anulado', 'sin-orden', 'trasbordo-evidencia', 'trasbordo-pendiente', 'checklist-fallas', 'checklist-riesgo'];
const FILTERS: Array<{ id: Filter; label: string; empty: string }> = [
  { id: 'todas', label: 'Todas', empty: 'Ningún camión ni celular salió, regresó o dejó de comunicarse, y no llegó ningún checklist.' },
  { id: 'sin-leer', label: 'Sin leer', empty: 'Ya leíste todas las notificaciones.' },
  { id: 'alertas', label: 'Alertas', empty: 'Ningún camión en marcha ni celular dejó de comunicarse, y ningún camión tuvo fallas en su checklist, perdió un pedido anulado ni esperó su orden de despacho o la evidencia de un trasbordo.' },
  { id: 'celulares', label: 'Celulares', empty: 'Sin novedades de los celulares.' },
  { id: 'checklist', label: 'Checklist', empty: 'No se recibió ningún checklist.' },
];
const exactTime = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });

const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' });

/** Panel lateral derecho: no bloquea la pantalla, se puede seguir trabajando con él abierto. */
export function NotificationsPanel() {
  const { open } = useFleetNotifications();
  return open ? <OpenPanel /> : null;
}

function OpenPanel() {
  const { items, unread, muted, sound, loading, error, loaded } = useFleetNotifications();
  const showUnit = useShowUnit();
  const showChecklist = useShowChecklist();
  const showCancelled = useShowCancelled();
  const showLoads = useShowLoads();
  const showPhone = useShowPhone();
  const showTransfers = useShowTransfers();
  const [filter, setFilter] = useState<Filter>('todas');
  const [now, setNow] = useState(Date.now);
  /** Día elegido (AAAA-MM-DD); vacío = lo reciente, desde `since`. */
  const [day, setDay] = useState('');
  const [since, setSince] = useState(() => limaDayStart(Date.now()));
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = panel.current;
    root?.focus();
    dismissAllAlerts();
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearInterval(timer);
      // Vuelve a la campana solo si el foco seguía en el panel
      if (root?.contains(document.activeElement) || document.activeElement === document.body) previous?.focus();
    };
  }, []);

  const today = new Date(limaDayStart(now)).toISOString().slice(0, 10);
  const from = day ? Date.parse(`${day}T00:00:00-05:00`) : since;
  const visible = items.filter((item) => item.at >= from && (!day || item.at < from + DAY_MS)
    && (filter === 'todas' || (filter === 'sin-leer' ? !item.read : filter === 'celulares' ? Boolean(item.phone) : filter === 'checklist' ? Boolean(item.checklist) : ALERTS.includes(item.kind))));
  const pickDay = (value: string) => {
    setDay(value);
    if (value) void loadDay(Date.parse(`${value}T00:00:00-05:00`));
  };
  // Si falla, el día no se da por visto: el siguiente intento vuelve a pedirlo
  const showPreviousDay = async () => {
    if (await loadDay(since - DAY_MS)) setSince(since - DAY_MS);
  };
  const show = (item: FleetNotification) => {
    markRead(item.id);
    // Se cierra para no tapar el camión en el mapa
    closeNotifications();
    if (item.phone) showPhone(item.phone.deviceId);
    else if (item.checklist) showChecklist(item);
    else if (item.order) showCancelled();
    else if (item.load) showLoads();
    else if (item.transfer) showTransfers();
    else showUnit(item.unitId);
  };

  return (
    <aside ref={panel} className="notifications-panel" aria-labelledby="notificaciones-titulo" tabIndex={-1}
      onKeyDown={(event) => { if (event.key === 'Escape') closeNotifications(); }}>
      <header>
        <h2 id="notificaciones-titulo">Notificaciones</h2>
        <button type="button" className="notifications-panel__close" aria-label="Cerrar notificaciones" onClick={closeNotifications}>
          <i className="pi pi-times" aria-hidden="true" />
        </button>
        <p role="status">
          {unread === 0 ? 'Todo leído' : `${unread} ${unread === 1 ? 'notificación' : 'notificaciones'} sin leer`}
        </p>
        <button type="button" className="notifications-panel__read" disabled={unread === 0} onClick={markAllRead}>
          Marcar todo como leído
        </button>
      </header>

      <div className="notifications-panel__filters" role="group" aria-label="Filtrar notificaciones">
        {FILTERS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>
      <div className="notifications-panel__day">
        <label>Fecha
          {/* iPhone deja en blanco una fecha sin elegir: el texto lo pone la hoja de estilos */}
          <span className={`notifications-panel__date ${day ? '' : 'is-empty'}`}>
            <input type="date" value={day} max={today} onChange={(event) => pickDay(event.target.value)} />
          </span>
        </label>
        {day && <button type="button" onClick={() => pickDay('')}>Ver lo reciente</button>}
      </div>
      {error && <p className="notifications-panel__error" role="alert">{error}</p>}

      <div className="notifications-panel__list">
        {visible.length === 0 && loading > 0 && <p className="notifications-panel__loading" role="status">Cargando historial…</p>}
        {visible.length === 0 && loading === 0 && (loaded || !error) && (
          <div className="notifications-panel__empty">
            <i className="pi pi-bell" aria-hidden="true" />
            <strong>{day ? 'Sin novedades ese día' : 'Sin novedades por ahora'}</strong>
            <p>{FILTERS.find(({ id }) => id === filter)?.empty}</p>
          </div>
        )}
        {groupByDay(visible, now).map(({ day, items: ofDay }) => (
          <section key={day}>
            <h3>{day}</h3>
            <ul>
              {ofDay.map((item) => {
                const { title, text } = alertText(item);
                const reason = stopReason(item);
                return (
                  <li key={item.id} className={`notification ${item.read ? '' : 'is-unread'}`}>
                    <span className={`notification__icon is-${item.kind}`}>
                      <i className={`pi ${alertStyle[item.kind].icon}`} aria-hidden="true" />
                    </span>
                    <div className="notification__body">
                      <span>{title}</span>
                      <strong>{item.plate}</strong>
                      <p>{text}</p>
                      {reason && <p className="notification__reason">{reason}</p>}
                      {item.phone?.position && (
                        <p className="notification__position">Posición: {item.phone.position.latitude.toFixed(5)}, {item.phone.position.longitude.toFixed(5)}</p>
                      )}
                      <time dateTime={new Date(item.at).toISOString()} title={exactTime.format(item.at)}>
                        {clock.format(item.at)} · {timeAgo(item.at, now)}
                      </time>
                    </div>
                    {!item.read && (
                      <button type="button" className="notification__unread" title="Marcar como leída"
                        aria-label={`Marcar como leída: ${title}, ${item.plate}`} onClick={() => markRead(item.id)} />
                    )}
                    <div className="notification__actions">
                    {item.phone?.position && (
                      <a className="notification__show" target="_blank" rel="noreferrer" aria-label={`Ver dónde estaba ${item.plate} en Google Maps`}
                        href={`https://www.google.com/maps/search/?api=1&query=${item.phone.position.latitude},${item.phone.position.longitude}`}>
                        <i className="pi pi-map-marker" aria-hidden="true" /> Ver dónde
                      </a>
                    )}
                    <button type="button" className="notification__show" aria-label={`${item.phone ? 'Ver celular de' : item.checklist ? 'Ver inspección de' : item.order ? 'Ver pedidos anulados de' : item.load ? 'Ver camiones con pedidos:' : item.transfer ? 'Ver trasbordos de' : 'Ver vehículo'} ${item.plate}`} onClick={() => show(item)}>
                      {item.phone ? 'Ver celular' : item.checklist ? 'Ver inspección' : item.order ? 'Ver anulados' : item.load ? 'Ver camiones' : item.transfer ? 'Ver trasbordos' : 'Ver vehículo'} <i className="pi pi-arrow-up-right" aria-hidden="true" />
                    </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!day && (
          <button type="button" className="notifications-panel__older" disabled={loading > 0} onClick={() => void showPreviousDay()}>
            {loading > 0 ? 'Cargando…' : 'Ver día anterior'}
          </button>
        )}
      </div>

      <label className="notifications-panel__mute">
        <input type="checkbox" checked={!muted} onChange={(event) => setMuted(!event.target.checked)} />
        Mostrar avisos en pantalla
      </label>
      <label className="notifications-panel__mute">
        <input type="checkbox" checked={sound} onChange={(event) => setSound(event.target.checked)} />
        Sonido al llegar un aviso
      </label>
    </aside>
  );
}
