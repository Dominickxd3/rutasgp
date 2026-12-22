import { useEffect, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { useSearchParams } from 'react-router-dom';

import { formatClock } from '../../celulares/utilidades/device-format';
import { ChecklistDialog } from '../componentes/ChecklistDialog';
import { VehicleDialog } from '../componentes/VehicleDialog';
import { fetchChecklists, type ChecklistList, type ChecklistSummary } from '../servicios/checklist.service';
import { coverage, filterRows, fleetRows, statusInfo, todayInLima, type FleetFilter } from '../utilidades/checklist-format';
import '../../celulares/componentes/celulares.scss';
import '../../accesosApp/componentes/accesos.scss';
import '../componentes/checklist.scss';

const filters: Array<{ value: FleetFilter; label: string }> = [
  { value: 'todos', label: 'Todos' }, { value: 'pendientes', label: 'Pendientes' },
  { value: 'recibidos', label: 'Recibidos' }, { value: 'fallas', label: 'Con fallas' },
];
const emptyText: Record<FleetFilter, string> = {
  todos: 'No hay vehículos registrados.', pendientes: 'Todos los vehículos tienen su inspección.',
  recibidos: 'Todavía no se han recibido inspecciones en esta fecha.', fallas: 'Ninguna inspección reportó fallas en esta fecha.',
};
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Control preoperacional: qué vehículos se inspeccionaron en el día, cuáles faltan y cuáles tienen fallas. */
export function ChecklistPage() {
  const [day, setDay] = useState(() => todayInLima(Date.now()));
  const [version, setVersion] = useState(0);
  useCambios(['checklist'], () => setVersion((current) => current + 1));
  const [data, setData] = useState<ChecklistList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FleetFilter>('todos');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<{ plate: string; row: string; inspection: Pick<ChecklistSummary, 'id' | 'plate' | 'date'> | null } | null>(null);

  // Desde una notificación: abre ese checklist en su día
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const [id, plate, date] = [params.get('id'), params.get('placa'), params.get('fecha')];
    if (!id) return;
    if (plate && date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setDay(date);
      setVersion((current) => current + 1);
      setOpen({ plate, row: `vehiculo-${id}`, inspection: { id, plate, date } });
    }
    setParams({}, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchChecklists(day, day).then(
      (loaded) => { if (active) { setData(loaded); setError(null); } },
      // Sin datos viejos: podrían ser de otra fecha
      (reason) => { if (active) { setData(null); setError(reason instanceof Error ? reason.message : 'No se pudieron leer las inspecciones.'); } },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [day, version]);

  // Los checklists van llegando durante la mañana
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setVersion((current) => current + 1); }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const vehicles = data?.vehicles ?? [];
  const inspections = data?.inspections ?? [];
  const rows = fleetRows(vehicles, inspections);
  const shown = filterRows(rows, filter, query);
  const { done, percent } = coverage(vehicles, inspections);
  const pending = vehicles.length - done;
  const cards = [
    { label: 'Vehículos registrados', icon: 'pi-truck', value: vehicles.length, tone: '' },
    { label: 'Inspecciones recibidas', icon: 'pi-check-square', value: inspections.length, tone: 'is-ok' },
    { label: 'Sin inspección recibida', icon: 'pi-clock', value: pending, tone: 'is-wait' },
    { label: 'Riesgos reportados', icon: 'pi-exclamation-triangle', value: inspections.reduce((sum, item) => sum + item.risks, 0), tone: 'is-bad' },
  ];

  const close = () => {
    if (open) document.getElementById(open.row)?.focus();
    setOpen(null);
  };

  return (
    <div className="celulares-page accesos-page checklist-page">
      <section className="celulares" aria-labelledby="checklist-titulo">
        <header className="accesos__head">
          <div>
            <h2 id="checklist-titulo">Inspecciones vehiculares</h2>
            <p>Control preoperacional de flota</p>
          </div>
          <input type="date" className="checklist__day" aria-label="Fecha de las inspecciones" value={day} max={todayInLima(Date.now())}
            onChange={(event) => { if (event.target.value) setDay(event.target.value); }} />
          <button type="button" className="celulares__icon-button" aria-label="Actualizar" title="Actualizar" disabled={loading}
            onClick={() => setVersion((current) => current + 1)}>
            <i className={`pi pi-refresh ${loading ? 'pi-spin' : ''}`} aria-hidden="true" />
          </button>
        </header>

        <dl className="checklist__cards">
          {cards.map((card) => (
            <div key={card.label} className={card.tone}>
              <dt>{card.label}<i className={`pi ${card.icon}`} aria-hidden="true" /></dt>
              <dd>{data ? card.value : '–'}</dd>
            </div>
          ))}
        </dl>

        {error && <p className="celulares__error" role="alert">{error}</p>}
        {!data && !error && <p className="celulares__empty" role="status">Cargando inspecciones…</p>}
        {data && (
          <>
            <div className="checklist__coverage">
              <p><strong id="checklist-cobertura">Cobertura de inspección</strong><strong>{percent}%</strong></p>
              <progress max={100} value={percent} aria-labelledby="checklist-cobertura" />
              <small>{done} de {vehicles.length} vehículos con checklist recibido</small>
            </div>

            {pending > 0 && (
              <div className="checklist__alert">
                <i className="pi pi-exclamation-circle" aria-hidden="true" />
                <div>
                  <strong>{plural(pending, 'vehículo sin inspección registrada', 'vehículos sin inspección registrada')}</strong>
                  <p>{inspections.length ? 'Están en «Pendientes».' : 'Todavía no se han recibido inspecciones para la fecha seleccionada.'}</p>
                </div>
              </div>
            )}

            <h3 className="checklist__title">Inspecciones de flota</h3>
            <div className="accesos__filters" role="group" aria-label="Estado de la inspección">
              {filters.map((item) => (
                <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>
                  {item.label} {filterRows(rows, item.value).length}</button>
              ))}
            </div>
            <input type="search" className="accesos__search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por placa o conductor…" aria-label="Buscar por placa o conductor" />

            {!shown.length ? <p className="celulares__empty">{query.trim() ? 'Ningún vehículo coincide con la búsqueda.' : emptyText[filter]}</p> : (
              <div>
                <div className="checklist__row checklist__row--head" aria-hidden="true">
                  <span>Vehículo</span><span>Resultado técnico</span><span>Conductor</span><span>Hora</span><span />
                </div>
                <ul className="checklist__list" aria-label="Vehículos">
                  {shown.map(({ plate, status, inspection }) => {
                    const id = `vehiculo-${inspection?.id ?? plate}`;
                    return (
                      <li key={id} className="checklist__row">
                        <button type="button" id={id} className="checklist__vehicle" onClick={() => setOpen({ plate, row: id, inspection })}>
                          <i className="pi pi-truck" aria-hidden="true" />{plate}</button>
                        <span className="checklist__status"><em className={`accesos__tag ${statusInfo[status].tone}`}>{statusInfo[status].label}</em></span>
                        <span className="checklist__who">{inspection?.inspector ?? '—'}</span>
                        <span className="checklist__hour">{inspection ? formatClock(inspection.completedAt) : '—'}</span>
                        <i className="pi pi-chevron-right" aria-hidden="true" />
                      </li>
                    );
                  })}
                </ul>
                <p className="checklist__foot">Mostrando {new Set(shown.map((row) => row.plate)).size} de {new Set(rows.map((row) => row.plate)).size} vehículos</p>
              </div>
            )}
          </>
        )}
      </section>
      {open && (open.inspection
        ? <ChecklistDialog key={open.inspection.id} summary={open.inspection} onClose={close} />
        : <VehicleDialog plate={open.plate} day={day} onClose={close}
            onOpen={(inspection) => setOpen({ ...open, inspection })} />)}
    </div>
  );
}
