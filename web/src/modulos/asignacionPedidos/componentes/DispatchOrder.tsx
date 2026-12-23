import { useState } from 'react';
import { askConfirmation, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useSchedule } from '../hooks/useSchedule';
import { confirmOrder } from '../servicios/schedule.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import { buscarPersonas } from '../utilidades/buscar-personas';
import { cumplimiento, retorno } from '../utilidades/cumplimiento';
import { estadoSalida } from '../utilidades/estado-salida';
import { routeLabel } from '../utilidades/order-labels';
import { resumenRutas } from '../utilidades/resumen-rutas';
import { DepartureDialog } from './DepartureDialog';
import './dispatch-order.scss';

const TONE = { ok: 'dispatch-tag--loaded', late: 'dispatch-tag--pending', neutral: 'dispatch-tag--muted' };
type Filter = 'all' | 'pending' | 'done';
const FILTERS: [Filter, string][] = [['all', 'Todos'], ['pending', 'Pendientes'], ['done', 'Programados']];

/** Orden de despacho del día: a qué hora sale cada camión, con quién, y si cumplió. */
export function DispatchOrder({ date, orders, vehicles }: { date: string; orders: Order[]; vehicles: Vehicle[] }) {
  const { schedule, error, reload } = useSchedule(date);
  // null = camión por elegir
  const [opened, setOpened] = useState<{ vehicleId: number | null } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  if (!schedule) return <p className={error ? 'dispatch-message dispatch-message--error' : 'dispatch-empty'} role={error ? 'alert' : 'status'}>
    {error || 'Cargando la orden de despacho…'}</p>;

  const { order, departures, exits, entries, ready, returnReady } = schedule;
  const ordersOf = (vehicleId: number) => orders.filter(item => item.id_vehiculo === vehicleId);
  // Los que llevan pedidos ese día y los que ya tienen salida, aunque no lleven
  const rows = [
    ...vehicles.filter(({ id_vehiculo: id }) => ordersOf(id).length || departures.some(item => item.vehicleId === id))
      .map(({ id_vehiculo: id, placa }) => ({ id, plate: placa.trim() })),
    ...departures.filter(item => !vehicles.some(({ id_vehiculo: id }) => id === item.vehicleId)).map(item => ({ id: item.vehicleId, plate: item.plate })),
  ].map(row => {
    const departure = departures.find(item => item.vehicleId === row.id);
    return { ...row, departure, load: ordersOf(row.id), ...estadoSalida(departure) };
  }).sort((a, b) => a.plate.localeCompare(b.plate, 'es'));
  const pending = rows.filter(row => !row.complete);
  const visible = rows.filter(row => (filter === 'all' || row.complete === (filter === 'done'))
    && buscarPersonas([{ id: row.id, name: [row.plate, row.plate.replace('-', ''), row.departure?.driver.name, row.departure?.assistant?.name].join(' ') }], search).length > 0);
  const count = { all: null, pending: pending.length, done: rows.length - pending.length };
  const draft = order?.status !== 'CONFIRMADA';

  async function confirm() {
    const text = pending.length
      ? `${pending.length === 1 ? '1 camión sigue' : pending.length + ' camiones siguen'} sin completar: ${pending.slice(0, 5).map(({ plate, label }) => `${plate} (${label.toLowerCase()})`).join(', ')}${pending.length > 5 ? '…' : ''}.`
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
      <button type="button" className="dispatch-btn dispatch-btn--primary" aria-haspopup="dialog" onClick={() => setOpened({ vehicleId: null })}>
        <i className="pi pi-plus" aria-hidden="true" /> Programar camión</button>
    </div>
    <input type="search" className="dispatch-day__search" aria-label="Buscar vehículo, chofer o auxiliar" placeholder="Buscar vehículo, chofer o auxiliar…"
      value={search} onChange={event => setSearch(event.target.value)} />

    {visible.length > 0 ? <table className="dispatch-order__table dispatch-day__table">
      <thead><tr><th scope="col">Vehículo</th><th scope="col">Pedidos</th><th scope="col">Hora de salida</th><th scope="col">Retorno previsto</th>
        <th scope="col">Personal</th><th scope="col">Estado</th><th scope="col"><span className="dispatch-sr">Acción</span></th></tr></thead>
      <tbody>{visible.map(({ id, plate, departure, load, label, complete }) => <tr key={id} onClick={() => setOpened({ vehicleId: id })}>
        <th scope="row"><i className="pi pi-truck" aria-hidden="true" />{plate}</th>
        <td data-label="Pedidos" title={resumenRutas(load.map(routeLabel))}>{load.length}</td>
        <td data-label="Hora de salida">{departure ? <strong>{departure.time}</strong> : <span>Sin horario</span>}</td>
        <td data-label="Retorno previsto">{departure?.returnTime ? <strong>{departure.returnTime}</strong> : <span>Sin horario</span>}</td>
        <td data-label="Personal" className="dispatch-day__crew">
          <div><i className="pi pi-user" role="img" aria-label="Chofer" />{departure?.driver.name ?? 'Sin chofer'}</div>
          <div><i className="pi pi-users" role="img" aria-label="Auxiliar" /><span>{departure?.assistant?.name ?? 'Sin auxiliar'}</span></div></td>
        <td data-label="Estado"><span className={'dispatch-tag ' + (complete ? 'dispatch-tag--loaded' : departure ? 'dispatch-tag--pending' : 'dispatch-tag--muted')}>{label}</span></td>
        <td><button type="button" className="dispatch-btn" aria-haspopup="dialog">{complete ? 'Editar' : departure ? 'Completar' : 'Programar'}<span className="dispatch-sr"> {plate}</span></button></td>
      </tr>)}</tbody>
    </table> : <p className="dispatch-empty">{!rows.length ? 'Todavía no hay camiones con pedidos en esta fecha.'
      : search.trim() ? 'Ningún vehículo ni persona coincide.' : filter === 'pending' ? 'No queda ningún camión pendiente.' : 'Todavía no hay camiones programados.'}</p>}

    {departures.length > 0 && <section className="dispatch-order__card" aria-labelledby="cumplimiento">
      <h2 id="cumplimiento">Cumplimiento de despachos</h2>
      <p className="dispatch-order__hint">La salida y el retorno reales los detecta el GPS al dejar la planta y al volver a ella.</p>
      <table className="dispatch-order__table dispatch-day__real">
        <thead><tr><th scope="col">Vehículo</th><th scope="col">Salida prevista</th><th scope="col">Salida real</th><th scope="col">Retorno previsto</th><th scope="col">Retorno real</th></tr></thead>
        <tbody>{departures.map(({ vehicleId, plate, time, returnTime }) => {
          const own = exits.filter(item => item.vehicleId === vehicleId);
          const out = cumplimiento(date, time, own);
          const back = retorno(date, time, returnTime, own, entries.filter(item => item.vehicleId === vehicleId));
          return <tr key={vehicleId}><th scope="row">{plate}</th><td data-label="Salida prevista">{time}</td>
            <td data-label="Salida real">{out.exit} <span className={'dispatch-tag ' + TONE[out.tone]}>{out.label}</span></td>
            <td data-label="Retorno previsto">{returnTime ?? '—'}</td>
            <td data-label="Retorno real">{back.entry ?? (back.label ? null : '—')} {back.label && <span className={'dispatch-tag ' + TONE[back.tone]}>{back.label}</span>}</td></tr>;
        })}</tbody>
      </table>
    </section>}

    {opened && <DepartureDialog date={date} vehicleId={opened.vehicleId} departures={departures} vehicles={vehicles} ordersOf={ordersOf}
      ready={ready} returnReady={returnReady} onSaved={reload} onClose={() => setOpened(null)} />}
  </div>;
}
