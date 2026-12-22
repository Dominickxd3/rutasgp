import { useCallback, useState } from 'react';

import { formatClock, formatDay, parseModel } from '../../celulares/utilidades/device-format';
import type { useAccessAudit } from '../hooks/useAccessAudit';
import type { AccessEvent, GoogleAccount } from '../servicios/access.service';
import { actionInfo, displayName, eventAuthor, filterEvents, noDevice, periodOf, type AuditFilter } from '../utilidades/access-format';
import { locationSummary } from '../utilidades/access-location';
import { AccessEventPanel } from './AccessEventPanel';

const filters: Array<{ value: AuditFilter; label: string }> = [
  { value: 'todos', label: 'Todos' }, { value: 'solicitudes', label: 'Solicitudes' }, { value: 'aprobaciones', label: 'Aprobaciones' },
  { value: 'retiros', label: 'Bloqueos' }, { value: 'ingresos', label: 'Ingresos y salidas' },
];

interface Props { source: ReturnType<typeof useAccessAudit>; accounts: GoogleAccount[] }

/** Historial de actividad; al elegir un evento se abre su detalle en una ventana flotante. */
export function AccessAuditList({ source, accounts }: Props) {
  const { audit, error, loadingMore, loadMore } = source;
  const [filter, setFilter] = useState<AuditFilter>('todos');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<AccessEvent | null>(null);

  const close = useCallback(() => {
    // El foco vuelve a la fila desde la que se abrió
    if (selected) document.getElementById(`acceso-evento-${selected.id}`)?.focus();
    setSelected(null);
  }, [selected]);

  const events = filterEvents(audit?.events ?? [], filter, query);
  return (
    <>
      <section className="accesos__audit" aria-labelledby="accesos-historial">
        <h3 id="accesos-historial">Historial de actividad</h3>
        <input type="search" className="accesos__search" value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar usuario, dispositivo o evento…" aria-label="Buscar usuario, dispositivo o evento" />
        <div className="accesos__filters" role="group" aria-label="Tipo de evento">
          {filters.map((item) => (
            <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>{item.label}</button>
          ))}
        </div>

        {error && <p className="celulares__error" role="alert">{error}</p>}
        {audit && !audit.recording && (
          <p className="accesos__notice">El historial completo aún no está activado. Por ahora se ve la solicitud y la última decisión de cada cuenta.</p>
        )}
        {!audit && !error && <p className="celulares__empty" role="status">Cargando la auditoría…</p>}
        {audit && !events.length && <p className="celulares__empty">Ningún evento coincide con la búsqueda.</p>}
        {events.length > 0 && (
          <>
            <div className="accesos__event accesos__event--head" aria-hidden="true">
              <span>Fecha y hora</span><span>Cuenta / Dispositivo</span><span>Evento</span><span>Ubicación</span><span>Responsable</span><span />
            </div>
            <ul className="accesos__events" aria-label="Eventos">
              {events.map((event) => {
                const info = actionInfo[event.action];
                const place = locationSummary(event);
                const phone = event.deviceModel ? parseModel(event.deviceModel) : null;
                return (
                  <li key={event.id}>
                    <button type="button" id={`acceso-evento-${event.id}`} className="accesos__event"
                      aria-pressed={selected?.id === event.id} onClick={() => setSelected(event)}>
                      <span className="accesos__cell-date"><strong>{formatDay(event.at)}</strong><small>{formatClock(event.at)}</small></span>
                      <span className="accesos__cell-who">
                        <strong>{displayName(event.name, event.account)}</strong>
                        <small>{phone?.name ?? noDevice(event)}</small>
                        {phone?.system && <small>{phone.system}</small>}
                      </span>
                      <span className="accesos__cell-tag"><em className={`accesos__tag is-${info.tone}`}>{info.tag}</em></span>
                      <span className={`accesos__cell-place${event.location ? '' : ' is-empty'}`}>
                        {place ? <>
                          <span>{event.location && <i className="pi pi-map-marker accesos__pin" aria-hidden="true" />}{place.title}</span>
                          <small>{place.note}{event.location && ' · Ver mapa'}</small>
                        </> : <span aria-label="No aplica">—</span>}
                      </span>
                      <span className="accesos__cell-by"><span>{eventAuthor(event)}</span>{event.ip && <small>IP {event.ip}</small>}</span>
                      <i className="pi pi-chevron-right" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <footer className="accesos__foot">
              <span>{events.length} de {audit!.total} registros · {periodOf(events)}</span>
              {audit!.nextBefore && (
                <button type="button" className="celulares__tool" disabled={loadingMore} onClick={() => void loadMore()}>
                  {loadingMore ? 'Cargando…' : 'Ver anteriores'}</button>
              )}
            </footer>
          </>
        )}
      </section>
      {selected && (
        <AccessEventPanel key={selected.id} event={selected} onClose={close}
          account={accounts.find((account) => account.email === selected.account) ?? null} />
      )}
    </>
  );
}
