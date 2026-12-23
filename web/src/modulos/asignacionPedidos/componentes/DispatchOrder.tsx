import { useState } from 'react';
import { askConfirmation, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useSchedule } from '../hooks/useSchedule';
import { confirmOrder } from '../servicios/schedule.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import type { Departure } from '../tipos/schedule.types';
import { buscarPersonas } from '../utilidades/buscar-personas';
import { porViaje, retorno, type Retorno } from '../utilidades/cumplimiento';
import { estadoSalida, type EstadoSalida } from '../utilidades/estado-salida';
import { routeLabel } from '../utilidades/order-labels';
import { resumenRutas } from '../utilidades/resumen-rutas';
import { DepartureDialog } from './DepartureDialog';
import { TruckHistoryDialog } from './TruckHistoryDialog';
import './dispatch-order.scss';

type Row = EstadoSalida & { key: string; id: number; plate: string; load: Order[]; departure?: Departure; trip: number | null; back: Retorno | null;
  /** El último viaje del camión: desde ahí se agrega otro. */
  last: boolean };
type Filter = 'all' | 'pending' | 'done';
const FILTERS: [Filter, string][] = [['all', 'Todos'], ['pending', 'Pendientes'], ['done', 'Programados']];

/** Orden de despacho del día: a qué hora sale cada camión, con quién, y si cumplió. */
export function DispatchOrder({ date, orders, vehicles }: { date: string; orders: Order[]; vehicles: Vehicle[] }) {
  const { schedule, error, reload } = useSchedule(date);
  // null = camión por elegir
  const [opened, setOpened] = useState<{ vehicleId: number | null; departureId: number | null } | null>(null);
  const [history, setHistory] = useState<{ id: number; plate: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  if (!schedule) return <p className={error ? 'dispatch-message dispatch-message--error' : 'dispatch-empty'} role={error ? 'alert' : 'status'}>
    {error || 'Cargando la orden de despacho…'}</p>;

  const { order, departures, exits, entries, ready, returnReady, tripsReady } = schedule;
  const ordersOf = (vehicleId: number) => orders.filter(item => item.id_vehiculo === vehicleId);
  // Los que llevan pedidos ese día y los que ya tienen salida, aunque no lleven
  const trucks = [
    ...vehicles.filter(({ id_vehiculo: id }) => ordersOf(id).length || departures.some(item => item.vehicleId === id))
      .map(({ id_vehiculo: id, placa }) => ({ id, plate: placa.trim() })),
    ...[...new Map(departures.filter(item => !vehicles.some(({ id_vehiculo: id }) => id === item.vehicleId)).map(item => [item.vehicleId, { id: item.vehicleId, plate: item.plate }])).values()],
  ].sort((a, b) => a.plate.localeCompare(b.plate, 'es'));
  /** Los viajes de un camión en orden, cada uno con lo que el GPS detectó para él. */
  const tripsOf = (vehicleId: number) => {
    const own = departures.filter(item => item.vehicleId === vehicleId).sort((a, b) => a.time.localeCompare(b.time));
    const moves = porViaje(date, own.map(({ time }) => time), exits.filter(item => item.vehicleId === vehicleId), entries.filter(item => item.vehicleId === vehicleId));
    return own.map((departure, index) => ({ departure, trip: own.length > 1 ? index + 1 : null,
      back: retorno(date, departure.time, departure.returnTime, moves[index].exits, moves[index].entries) }));
  };
  // Una fila por viaje; el camión sin programar tiene una sola
  const rows = trucks.flatMap((truck): Row[] => {
    const trips = tripsOf(truck.id);
    const load = ordersOf(truck.id);
    if (!trips.length) return [{ ...truck, key: 't' + truck.id, departure: undefined, trip: null, back: null, load, last: false, ...estadoSalida() }];
    return trips.map((item, index) => ({ ...truck, ...item, key: 'v' + item.departure.id, load, last: index === trips.length - 1, ...estadoSalida(item.departure) }));
  });
  const pending = rows.filter(row => !row.complete);
  const visible = rows.filter(row => (filter === 'all' || row.complete === (filter === 'done'))
    && buscarPersonas([{ id: row.id, name: [row.plate, row.plate.replace('-', ''), row.departure?.driver.name, row.departure?.assistant?.name].join(' ') }], search).length > 0);
  const count = { all: null, pending: pending.length, done: rows.length - pending.length };
  const draft = order?.status !== 'CONFIRMADA';

  async function confirm() {
    const text = pending.length
      ? `${pending.length === 1 ? '1 salida sigue' : pending.length + ' salidas siguen'} sin completar: ${pending.slice(0, 5).map(({ plate, label }) => `${plate} (${label.toLowerCase()})`).join(', ')}${pending.length > 5 ? '…' : ''}.`
      : 'Quedará registrado quién la confirmó. Después podrás corregir una salida si hace falta.';
    if (!(await askConfirmation({ title: `¿Confirmar la orden ${order?.number ?? ''}?`, text, confirmLabel: 'Sí, confirmar' }))) return;
    setConfirming(true);
    try {
      await confirmOrder(date);
      notifySuccess('Orden confirmada', order?.number);
    } catch (failure) {
      notifyError('No se confirmó la orden', (failure as Error).message);
    } finally {
      setConfirming(false);
      reload();
    }
  }

  return <div className="dispatch-order">
    {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
    {!ready && <p className="dispatch-order__notice" role="status">Todavía no se puede guardar: falta activar las órdenes de despacho en la base de datos.</p>}

    {order && <p className="dispatch-day__order"><span><strong>{order.number}</strong> · {draft ? 'Borrador' : 'Confirmada por ' + order.confirmedBy} · Programado por {order.createdBy}</span>
      {draft && departures.length > 0 && <button type="button" className="dispatch-btn" disabled={confirming || !ready}
        onClick={() => void confirm()}>{confirming ? 'Confirmando…' : 'Confirmar orden'}</button>}</p>}
    <div className="dispatch-day__tools">
      <div className="dispatch-day__filters" role="group" aria-label="Filtrar por estado">
        {FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
          {label}{count[key] !== null && ' · ' + count[key]}</button>)}
      </div>
      <button type="button" className="dispatch-btn dispatch-btn--primary" aria-haspopup="dialog" onClick={() => setOpened({ vehicleId: null, departureId: null })}>
        <i className="pi pi-plus" aria-hidden="true" /> Programar camión</button>
    </div>
    <input type="search" className="dispatch-day__search" aria-label="Buscar vehículo, chofer o auxiliar" placeholder="Buscar vehículo, chofer o auxiliar…"
      value={search} onChange={event => setSearch(event.target.value)} />

    {visible.length > 0 ? <table className="dispatch-order__table dispatch-day__table">
      <thead><tr><th scope="col">Vehículo</th><th scope="col">Pedidos</th><th scope="col">Hora de salida</th><th scope="col">Retorno</th>
        <th scope="col">Personal</th><th scope="col">Estado</th><th scope="col"><span className="dispatch-sr">Acción</span></th></tr></thead>
      <tbody>{visible.map(({ key, id, plate, trip, last, departure, back, load, label, complete }) => { const entry = back?.entry; return <tr key={key} onClick={() => setOpened({ vehicleId: id, departureId: departure?.id ?? null })}>
        <th scope="row"><i className="pi pi-truck" aria-hidden="true" />{plate}{trip && <small>Viaje {trip}</small>}</th>
        <td data-label="Pedidos" title={trip && trip > 1 ? 'Los pedidos del camión se cuentan en el viaje 1' : resumenRutas(load.map(routeLabel))}>{trip && trip > 1 ? <span>—</span> : load.length}</td>
        <td data-label="Hora de salida">{departure ? <strong>{departure.time}</strong> : <span>Sin horario</span>}</td>
        <td data-label="Retorno">{entry ? <><strong>{entry}</strong><small>Llegó a planta{departure?.returnTime && ' · previsto ' + departure.returnTime}</small></>
          : departure?.returnTime ? <><strong>{departure.returnTime}</strong><small>Previsto</small></> : <span>Sin horario</span>}</td>
        <td data-label="Personal" className="dispatch-day__crew">
          <div><i className="pi pi-user" role="img" aria-label="Chofer" />{departure?.driver.name ?? 'Sin chofer'}</div>
          <div><i className="pi pi-users" role="img" aria-label="Auxiliar" /><span>{departure?.assistant?.name ?? 'Sin auxiliar'}</span></div></td>
        <td data-label="Estado"><span className={'dispatch-tag ' + (complete ? 'dispatch-tag--loaded' : departure ? 'dispatch-tag--pending' : 'dispatch-tag--muted')}>{label}</span></td>
        <td>{last && tripsReady && <button type="button" className="dispatch-day__icon" aria-haspopup="dialog" aria-label={'Agregar otro viaje a ' + plate} title="Agregar otro viaje"
          onClick={event => { event.stopPropagation(); setOpened({ vehicleId: id, departureId: null }); }}><i className="pi pi-plus" aria-hidden="true" /></button>}
          <button type="button" className="dispatch-day__icon" aria-haspopup="dialog" aria-label={'Ver historial de ' + plate} title="Ver historial"
          onClick={event => { event.stopPropagation(); setHistory({ id, plate }); }}><i className="pi pi-history" aria-hidden="true" /></button>
          <button type="button" className="dispatch-btn" aria-haspopup="dialog">{complete ? 'Editar' : departure ? 'Completar' : 'Programar'}<span className="dispatch-sr"> {plate}</span></button></td>
      </tr>; })}</tbody>
    </table> : <p className="dispatch-empty">{!rows.length ? 'Todavía no hay camiones con pedidos en esta fecha.'
      : search.trim() ? 'Ningún vehículo ni persona coincide.' : filter === 'pending' ? 'No queda ningún camión pendiente.' : 'Todavía no hay camiones programados.'}</p>}

    {history && <TruckHistoryDialog vehicleId={history.id} plate={history.plate} onClose={() => setHistory(null)} />}
    {opened && <DepartureDialog date={date} vehicleId={opened.vehicleId} departureId={opened.departureId} departures={departures} vehicles={vehicles} ordersOf={ordersOf}
      ready={ready} returnReady={returnReady} tripsReady={tripsReady} onSaved={reload} onClose={() => setOpened(null)} />}
  </div>;
}
