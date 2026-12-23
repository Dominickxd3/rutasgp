import { useEffect, useRef, useState } from 'react';
import { fetchTruckHistory } from '../servicios/schedule.service';
import type { PastTrip } from '../tipos/schedule.types';
import { cumplimiento, porViaje, retorno } from '../utilidades/cumplimiento';
import { ComplianceTag } from './ComplianceTag';

const CLOSE_MS = 180;
const day = new Intl.DateTimeFormat('es-PE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

/** Salidas programadas de un camión, con la hora prevista y la que marcó la geocerca de planta. */
export function TruckHistoryDialog({ vehicleId, plate, onClose }: { vehicleId: number; plate: string; onClose: () => void }) {
  const [trips, setTrips] = useState<PastTrip[] | null>(null);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    const controller = new AbortController();
    fetchTruckHistory(vehicleId, controller.signal)
      .then(setTrips, (failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => { controller.abort(); clearTimeout(leaving.current); };
  }, [vehicleId]);
  function close() {
    if (leaving.current) return;
    leaving.current = setTimeout(onClose, CLOSE_MS);
    dialog.current?.close();
  }

  return <dialog ref={dialog} className="dispatch-dialog dispatch-dialog--form" aria-labelledby="historial-camion" onClose={close}
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="dispatch-dialog__box">
      <header className="dispatch-form__head">
        <span className="dispatch-dialog__icon"><i className="pi pi-history" aria-hidden="true" /></span>
        <div><h2 id="historial-camion">Historial de {plate}</h2><p>Hora prevista y hora real en la geocerca de planta</p></div>
        <button type="button" className="dispatch-dialog__close" aria-label="Cerrar" onClick={close}><i className="pi pi-times" aria-hidden="true" /></button>
      </header>
      <div className="dispatch-history">
        {error ? <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>
          : !trips ? <p className="dispatch-empty" role="status">Cargando el historial…</p>
          : !trips.length ? <p className="dispatch-empty">Este camión todavía no tiene salidas programadas.</p>
          : <table className="dispatch-order__table dispatch-day__real">
            <thead><tr><th scope="col">Fecha</th><th scope="col">Salida prevista</th><th scope="col">Salida real</th><th scope="col">Retorno previsto</th>
              <th scope="col">Retorno real</th><th scope="col">Personal</th></tr></thead>
            <tbody>{trips.map(({ date, time, returnTime, driver, assistant, exits: allExits, entries: allEntries }) => {
              const at = (list: string[]) => list.map(item => ({ vehicleId, at: item }));
              const times = trips.filter(item => item.date === date).map(item => item.time).sort();
              const { exits, entries } = porViaje(date, times, at(allExits), at(allEntries))[times.indexOf(time)];
              const out = cumplimiento(date, time, exits);
              const back = retorno(date, time, returnTime, exits, entries);
              return <tr key={date + time}><th scope="row">{day.format(new Date(date + 'T00:00:00Z'))}{times.length > 1 && <small className="dispatch-trip__hint"><br />Viaje {times.indexOf(time) + 1}</small>}</th>
                <td data-label="Salida prevista">{time}</td>
                <td data-label="Salida real"><ComplianceTag time={out.exit} {...out} /></td>
                <td data-label="Retorno previsto">{returnTime ?? '—'}</td>
                <td data-label="Retorno real"><ComplianceTag time={back.entry} {...back} /></td>
                <td data-label="Personal" className="dispatch-day__crew">{driver}<br /><span>{assistant ?? 'Sin auxiliar'}</span></td></tr>;
            })}</tbody>
          </table>}
      </div>
    </div>
  </dialog>;
}
