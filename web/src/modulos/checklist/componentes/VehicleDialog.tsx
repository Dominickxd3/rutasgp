import { useEffect, useRef, useState } from 'react';

import { formatClock } from '../../celulares/utilidades/device-format';
import { fetchChecklists, type ChecklistSummary } from '../servicios/checklist.service';
import { DialogHead } from './DialogHead';
import { addDays, formatDate, statusInfo, statusOf } from '../utilidades/checklist-format';

interface Props { plate: string; day: string; onClose: () => void; onOpen: (inspection: ChecklistSummary) => void }

/** Vehículo sin inspección en el día: lo dice y ofrece las que tuvo en los 30 días anteriores. */
export function VehicleDialog({ plate, day, onClose, onOpen }: Props) {
  const [previous, setPrevious] = useState<ChecklistSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    if (!dialog.current?.open) dialog.current?.showModal();
    fetchChecklists(addDays(day, -30), addDays(day, -1), plate).then(
      (loaded) => { if (active) setPrevious(loaded.inspections); },
      (reason) => { if (active) setError(reason instanceof Error ? reason.message : 'No se pudieron leer las inspecciones anteriores.'); },
    );
    return () => { active = false; };
  }, [plate, day]);

  return (
    <dialog ref={dialog} className="accesos__dialog" aria-labelledby="vehiculo-detalle" onClose={onClose}
      onClick={(click) => { if (click.target === click.currentTarget) onClose(); }}>
      <div className="accesos__panel">
        <DialogHead id="vehiculo-detalle" plate={plate} subtitle={formatDate(day)} onClose={onClose} />
        <div className="checklist__result">
          <i className="pi pi-clock" aria-hidden="true" />
          <div><strong>Inspección pendiente</strong><p>No se ha recibido la inspección de este vehículo en la fecha seleccionada.</p></div>
        </div>
        <section className="checklist__section">
          <h4>Inspecciones de los 30 días anteriores</h4>
          {error && <p className="celulares__error" role="alert">{error}</p>}
          {!previous && !error && <p className="checklist__muted" role="status">Cargando…</p>}
          {previous && !previous.length && <p className="checklist__muted">No tiene ninguna.</p>}
          {previous && previous.length > 0 && (
            <ul className="checklist__previous">
              {previous.map((item) => {
                const status = statusInfo[statusOf(item)];
                return (
                  <li key={item.id}>
                    <button type="button" onClick={() => onOpen(item)}>
                      <span>{formatDate(item.date)} · {formatClock(item.completedAt)}<small>{item.inspector}</small></span>
                      <em className={`accesos__tag ${status.tone}`}>{status.label}</em>
                      <i className="pi pi-chevron-right" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </dialog>
  );
}
