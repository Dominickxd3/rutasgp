import { useState } from 'react';
import { DateFilter } from '../componentes/DateFilter';
import { TruckDeliveriesDialog } from '../componentes/TruckDeliveriesDialog';
import { useDeliveries } from '../hooks/useDeliveries';
import { useDispatchBoard } from '../hooks/useDispatchBoard';
import { useSchedule } from '../hooks/useSchedule';
import { useTransfers } from '../hooks/useTransfers';
import { buscarPersonas } from '../utilidades/buscar-personas';
import { hoyEnLima } from '../utilidades/dispatch-format';
import { ESTADOS, repartos, type EstadoReparto } from '../utilidades/entregas';
import './dispatch.scss';
import '../componentes/dispatch-order.scss';
import '../componentes/deliveries.scss';

/** Control de entregas: cuánto avanzó cada camión y la evidencia de cada pedido. */
export function DeliveriesPage() {
  const [date, setDate] = useState(() => hoyEnLima());
  const [status, setStatus] = useState<EstadoReparto | 'TODOS'>('TODOS');
  const [search, setSearch] = useState('');
  const [opened, setOpened] = useState<string | null>(null);
  const { board, error: boardError } = useDispatchBoard(date);
  const { loaded, list, error: listError } = useDeliveries(date);
  const { schedule } = useSchedule(date);
  const { transfers, reload } = useTransfers(date);

  const trucks = board && loaded ? repartos(board.orders, list?.deliveries ?? [], transfers) : null;
  const crewOf = (plate: string) => (schedule?.departures ?? []).filter(item => item.plate.trim() === plate);
  const visible = (trucks ?? []).filter(truck => (status === 'TODOS' || truck.status === status)
    && buscarPersonas([{ id: 0, name: [truck.plate, truck.plate.replace('-', ''), ...crewOf(truck.plate).flatMap(item => [item.driver.name, item.assistant?.name ?? ''])].join(' ') }], search).length > 0);
  const truck = trucks?.find(({ plate }) => plate === opened);
  const error = boardError || listError;

  return <section className="dispatch">
    <header className="dispatch-head">
      <div>
        <p className="dispatch-eyebrow">Distribución / Entregas</p>
        <h1>Control de entregas</h1>
      </div>
      <div className="dispatch-head__actions"><DateFilter date={date} onChange={value => { setDate(value); setOpened(null); }} calendar /></div>
    </header>
    {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
    {!trucks && !error && <p className="dispatch-empty" role="status">Cargando entregas…</p>}
    {trucks && <div className="dispatch-order">
      {!list && <p className="dispatch-order__notice" role="status">El servidor todavía no recibe las entregas de la app: por ahora solo se ven los pedidos de cada camión.</p>}
      {list?.truncated && <p className="dispatch-order__notice" role="status">Hay más entregas de las que se pueden mostrar: el avance puede estar incompleto.</p>}
      <div className="delivery-tools">
        <input type="search" className="dispatch-day__search" aria-label="Buscar vehículo, chofer o auxiliar" placeholder="Buscar vehículo, chofer o auxiliar…"
          value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label="Filtrar por estado" value={status} onChange={event => setStatus(event.target.value as typeof status)}>
          <option value="TODOS">Todos los estados ({trucks.length})</option>
          {(Object.keys(ESTADOS) as EstadoReparto[]).map(key => <option key={key} value={key}>{ESTADOS[key].plural} ({trucks.filter(item => item.status === key).length})</option>)}
        </select>
      </div>
      {visible.length > 0 ? <table className="dispatch-order__table dispatch-day__table delivery-table">
        <thead><tr><th scope="col">Vehículo</th><th scope="col">Pedidos</th><th scope="col">Avance</th><th scope="col">Estado</th>
          <th scope="col"><span className="dispatch-sr">Acción</span></th></tr></thead>
        <tbody>{visible.map(({ plate, stops, attended, complete, partial, failed, handed, passed, status: state }) => <tr key={plate} onClick={() => setOpened(plate)}>
          <th scope="row"><i className="pi pi-truck" aria-hidden="true" />{plate}</th>
          <td data-label="Pedidos">{stops.length}</td>
          <td data-label="Avance" title={`${complete} completas, ${partial} parciales, ${failed} rechazadas o no realizadas, ${handed} al camión del cliente o agencia`}>
            <strong>{attended}/{stops.length} atendidos</strong>{passed.length > 0 && <small>{passed.length === 1 ? '1 pasó' : passed.length + ' pasaron'} a otro camión</small>}
            <div className="delivery-bar" aria-hidden="true">
              <i className="is-ok" style={{ flexGrow: complete + handed }} /><i className="is-partial" style={{ flexGrow: partial }} />
              <i className="is-bad" style={{ flexGrow: failed }} /><i style={{ flexGrow: stops.length - attended }} /></div></td>
          <td data-label="Estado"><span className={'dispatch-tag dispatch-tag--' + ESTADOS[state].tone}>{ESTADOS[state].label}</span></td>
          <td><button type="button" className="dispatch-btn" aria-haspopup="dialog">Ver<span className="dispatch-sr"> entregas de {plate}</span> <i className="pi pi-chevron-right" aria-hidden="true" /></button></td>
        </tr>)}</tbody>
      </table> : <p className="dispatch-empty">{trucks.length ? 'Ningún camión coincide con la búsqueda o el estado elegido.' : 'Todavía no hay camiones con pedidos en esta fecha.'}</p>}
      {truck && <TruckDeliveriesDialog key={truck.plate} truck={truck} date={date} schedule={schedule} transfers={transfers} onChanged={reload} onClose={() => setOpened(null)} />}
    </div>}
  </section>;
}
