import { GoogleMapsLogo } from '../../../compartido/mapas/GoogleMapsLogo';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import { parseModel } from '../../celulares/utilidades/device-format';
import { addressNear } from '../../geocercas/servicios/place-search.service';
import { fetchEventHistory, type AccessEvent, type GoogleAccount } from '../servicios/access.service';
import { actionInfo, detailText, displayName, eventAuthor, formatDate, initials, noDevice, roleLabel, webLabel } from '../utilidades/access-format';
import { hasPlace, locationText } from '../utilidades/access-location';

const AccessMap = lazy(() => import('./AccessMap').then((module) => ({ default: module.AccessMap })));

interface Props { event: AccessEvent; account: GoogleAccount | null; onClose: () => void }

const statusText = { PENDIENTE: 'Por aprobar', APROBADA: 'Persona permitida', RECHAZADA: 'Persona bloqueada' } as const;

/** Ventana flotante con el detalle de un evento: la persona, su celular y todo lo que pasó con esa cuenta. */
export function AccessEventPanel({ event, account, onClose }: Props) {
  const [history, setHistory] = useState<AccessEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const panel = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    if (!panel.current?.open) panel.current?.showModal();
    fetchEventHistory(event.id).then(
      (loaded) => { if (active) setHistory(loaded); },
      (reason) => { if (active) setError(reason instanceof Error ? reason.message : 'No se pudo leer el historial.'); },
    );
    return () => { active = false; };
  }, [event.id]);

  // Una consulta a Google por evento abierto; con un margen grande la calle no diría nada cierto
  useEffect(() => {
    const { location } = event;
    if (!location || (location.accuracyM ?? 0) > 500) return undefined;
    let active = true;
    addressNear(location).then((found) => { if (active) setNear(found?.address ?? null); }, () => undefined);
    return () => { active = false; };
  }, [event]);

  const info = actionInfo[event.action];
  const name = displayName(event.name, event.account);
  const phone = event.deviceModel ? parseModel(event.deviceModel) : null;
  return (
    // Esc la cierra el navegador; el clic fuera no la cierra, a propósito
    <dialog ref={panel} className="accesos__dialog" aria-labelledby="accesos-detalle" onClose={onClose}>
      <div className="accesos__panel">
      <header>
        <h3 id="accesos-detalle">Detalle de actividad</h3>
        <button type="button" className="celulares__icon-button" aria-label="Cerrar el detalle" title="Cerrar" onClick={onClose}>
          <i className="pi pi-times" aria-hidden="true" />
        </button>
        <em className={`accesos__tag is-${info.tone}`}>{info.title}</em>
      </header>

      <div className="accesos__panel-block">
        <div className="accesos__person">
          <span aria-hidden="true">{event.account ? initials(name) : <i className="pi pi-mobile" />}</span>
          <div>
            <strong>{name}</strong>
            {account && <small>App: {roleLabel(account.role)} · Web: {webLabel(account.webAccess)} · {statusText[account.status]}</small>}
            {event.account && event.account !== name && <small>{event.account}</small>}
          </div>
        </div>
        <dl>
          <div><dt>Dispositivo asociado</dt><dd>{phone?.name ?? noDevice(event)}{phone?.system && <small>{phone.system}</small>}</dd></div>
          <div><dt>IP de origen</dt><dd>{event.ip ?? 'No se guardó'}</dd></div>
        </dl>
      </div>

      {hasPlace(event) && (
        <div className="accesos__panel-block">
          <h4>Dónde fue</h4>
          {event.location && (
            <Suspense fallback={<div className="accesos__map" />}>
              <AccessMap location={event.location} label={`Mapa: ${info.title.toLowerCase()} de ${name}`} />
            </Suspense>
          )}
          {near && <p className="accesos__near"><strong>{near}</strong><small>Calle más cercana según Google</small></p>}
          <p className="accesos__place">{locationText(event)}</p>
          {event.location && (
            <a href={`https://www.google.com/maps/search/?api=1&query=${event.location.latitude},${event.location.longitude}`}
              target="_blank" rel="noreferrer"><GoogleMapsLogo /> Abrir en Google Maps</a>
          )}
        </div>
      )}

      <div className="accesos__panel-block">
        <h4>Historial de actividad</h4>
        {error && <p className="celulares__error" role="alert">{error}</p>}
        {!history && !error && <p className="celulares__muted" role="status">Cargando…</p>}
        {history && (
          <ol className="accesos__timeline">
            {history.map((item) => {
              const step = actionInfo[item.action];
              return (
                <li key={item.id} className={`is-${step.tone}`} aria-current={item.id === event.id ? 'true' : undefined}>
                  <i className={`pi ${step.icon}`} aria-hidden="true" />
                  <strong>{step.title}</strong>
                  <small>{formatDate(item.at)}</small>
                  <small>{item.by ? `${item.action === 'APROBADA' ? 'Autorizado' : 'Realizado'} por ${item.by}` : eventAuthor(item)}</small>
                  {item.role && item.action !== 'RECHAZADA' && <small>Rol en la app: {roleLabel(item.role)}</small>}
                  {item.detail && <small>{detailText(item.detail)}</small>}
                  {item.ip && <small>IP {item.ip}</small>}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      </div>
    </dialog>
  );
}
