import { useState } from 'react';
import { TransferDetail } from '../componentes/TransferDetail';
import { TransferDialog } from '../componentes/TransferDialog';
import { useDispatchBoard } from '../hooks/useDispatchBoard';
import { useSchedule } from '../hooks/useSchedule';
import { useTransfers } from '../hooks/useTransfers';
import { buscarPersonas } from '../utilidades/buscar-personas';
import { hoyEnLima, moverDia } from '../utilidades/dispatch-format';
import { estadoTrasbordo, horaTrasbordo, MOTIVOS, RECEPTORES, receptorDe, resumen, type Conteo } from '../utilidades/trasbordos';
import './dispatch.scss';
import '../componentes/dispatch-order.scss';
import '../componentes/deliveries.scss';
import '../componentes/transfers.scss';

const TOP = 5;
const short = (date: string) => date.split('-').reverse().join('/');

/** Todos los trasbordos de un periodo: dónde se repiten, con qué camión, por qué y si tienen sus pruebas. */
export function TransfersPage() {
  const today = hoyEnLima();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState('');
  const [opened, setOpened] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const { ready, transfers, loaded, error, reload } = useTransfers(from, to);
  // Se registra sobre el último día elegido
  const { board } = useDispatchBoard(to);
  const { schedule } = useSchedule(to);

  const periods: Array<[string, string]> = [['Hoy', today], ['7 días', moverDia(today, -6)], ['30 días', moverDia(today, -29)]];
  const total = resumen(transfers);
  const pending = transfers.filter(item => estadoTrasbordo(item).tone === 'pending').length;
  const visible = transfers.filter(item => buscarPersonas([{ id: item.id, name: [item.from.plate, item.from.plate.replace('-', ''), receptorDe(item), item.from.driver, item.to?.driver ?? '',
    MOTIVOS[item.reason], ...item.orders.flatMap(order => [order.number ?? '', order.client ?? ''])].join(' ') }], search).length > 0).sort((a, b) => b.at.localeCompare(a.at));
  const current = transfers.find(({ id }) => id === opened);
  const column = (title: string, list: Conteo[]) => <div><h3>{title}</h3><ol>{list.slice(0, TOP).map(({ name, orders }) => <li key={name}><span>{name}</span><strong>{orders}</strong></li>)}</ol></div>;

  return <section className="dispatch">
    <header className="dispatch-head">
      <div><p className="dispatch-eyebrow">Distribución / Trasbordos</p><h1>Trasbordos</h1></div>
      <div className="dispatch-head__actions"><button type="button" className="dispatch-btn dispatch-btn--primary" aria-haspopup="dialog" disabled={!ready || !board || !schedule}
        title={ready || !loaded ? undefined : 'Falta activar los trasbordos en la base de datos'} onClick={() => setCreating(true)}>Registrar trasbordo</button></div>
    </header>
    <div className="dispatch-order">
      {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
      {loaded && !ready && <p className="dispatch-order__notice" role="status">Todavía no se puede registrar: falta activar los trasbordos en la base de datos.</p>}
      <div className="transfer-period">
        <div className="dispatch-day__filters" role="group" aria-label="Periodo">{periods.map(([label, start]) => <button key={label} type="button" aria-pressed={from === start && to === today}
          onClick={() => { setFrom(start); setTo(today); }}>{label}</button>)}</div>
        <label>Desde<input type="date" value={from} max={to} onChange={event => { if (event.target.value && event.target.value <= to) setFrom(event.target.value); }} /></label>
        <label>Hasta<input type="date" value={to} min={from} max={today} onChange={event => { if (event.target.value && event.target.value >= from && event.target.value <= today) setTo(event.target.value); }} /></label>
      </div>
      {total.orders > 0 && <section aria-label="Resumen de pedidos trasbordados" className="transfer-summary">
        {column('Pedidos por ruta', total.zones)}{column('Camión que los entregó', total.trucks)}{column('Motivo', total.reasons)}</section>}
      {!loaded && !error && <p className="dispatch-empty" role="status">Cargando trasbordos…</p>}
      {transfers.length > 0 && <>
        <input type="search" className="dispatch-day__search" aria-label="Buscar placa, persona, pedido o cliente" placeholder="Buscar placa, persona, pedido o cliente…" value={search} onChange={event => setSearch(event.target.value)} />
        <p className="dispatch-trip__hint" role="status">{total.orders === 1 ? '1 pedido trasbordado' : total.orders + ' pedidos trasbordados'}{pending > 0 && ` · ${pending === 1 ? '1 trasbordo sin' : pending + ' trasbordos sin'} todas sus fotos`}</p></>}
      {visible.length > 0 ? <table className="dispatch-order__table dispatch-day__table delivery-table transfer-table">
        <thead><tr><th scope="col">Entregó</th><th scope="col">Recibió</th><th scope="col">Hora</th><th scope="col">Pedidos y motivo</th><th scope="col">Estado</th><th scope="col"><span className="dispatch-sr">Acción</span></th></tr></thead>
        <tbody>{visible.map(item => { const status = estadoTrasbordo(item); return <tr key={item.id} onClick={() => setOpened(item.id)}>
          <th scope="row"><i className="pi pi-truck" aria-hidden="true" />{item.from.plate}</th>
          <td data-label="Recibió"><strong>{receptorDe(item)}</strong><small>{RECEPTORES[item.type].label}</small></td>
          <td data-label="Hora"><strong>{horaTrasbordo(item.at)}</strong>{from !== to && <small>{short(item.date)}</small>}</td>
          <td data-label="Pedidos y motivo"><strong>{item.orders.length === 1 ? '1 pedido' : item.orders.length + ' pedidos'}</strong><small>{MOTIVOS[item.reason]}</small></td>
          <td data-label="Estado"><span className={'dispatch-tag dispatch-tag--' + status.tone}>{status.label}</span></td>
          <td><button type="button" className="dispatch-btn" aria-haspopup="dialog">Ver<span className="dispatch-sr"> trasbordo de {item.from.plate}</span></button></td>
        </tr>; })}</tbody>
      </table> : loaded && ready && <p className="dispatch-empty">{transfers.length ? 'Ningún trasbordo coincide con la búsqueda.' : 'No hay trasbordos en este periodo.'}</p>}
    </div>
    {creating && board && schedule && <TransferDialog date={to} orderId={null} orders={board.orders} vehicles={board.vehicles} departures={schedule.departures} truckOrders={schedule.truckOrders} transfers={transfers}
      onSaved={id => { setCreating(false); setOpened(id); reload(); }} onClose={() => setCreating(false)} />}
    {current && <TransferDetail key={current.id} transfer={current} onChanged={reload} onClose={() => setOpened(null)} />}
  </section>;
}
