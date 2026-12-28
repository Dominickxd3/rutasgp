import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlanDialog } from '../componentes/PlanDialog';
import { PlannedTransfers } from '../componentes/PlannedTransfers';
import { TransferDetail } from '../componentes/TransferDetail';
import { TransferDialog } from '../componentes/TransferDialog';
import { useDispatchBoard } from '../hooks/useDispatchBoard';
import { useSchedule } from '../hooks/useSchedule';
import { useTransfers } from '../hooks/useTransfers';
import { buscarPersonas } from '../utilidades/buscar-personas';
import { hoyEnLima } from '../utilidades/dispatch-format';
import { estadoTrasbordo, horaTrasbordo, MOTIVOS, porTrasbordar, previstoDe, RECEPTORES, receptorDe, type PorTrasbordar } from '../utilidades/trasbordos';
import './dispatch.scss';
import '../componentes/dispatch-order.scss';
import '../componentes/deliveries.scss';
import '../componentes/transfers.scss';

const short = (date: string) => date.split('-').reverse().join('/');

/** Lo que falta trasbordar hoy y lo registrado entre dos fechas, con sus pruebas. */
export function TransfersPage() {
  const navigate = useNavigate();
  const today = hoyEnLima();
  const [chosen, setChosen] = useState<'plan' | 'done' | null>(null);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState('');
  const [opened, setOpened] = useState<number | null>(null);
  /** El camión elegido en la lista, o 'libre' para elegirlo en la ventana. */
  const [creating, setCreating] = useState<PorTrasbordar | 'libre' | null>(null);
  const [planning, setPlanning] = useState<PorTrasbordar | null>(null);
  // «Por trasbordar» es siempre de hoy; las fechas son solo de lo registrado
  const day = chosen === 'plan' ? today : to;
  const { ready, transfers, plans, loaded, error, reload } = useTransfers(chosen === 'plan' ? today : from, day);
  const { board, error: boardError } = useDispatchBoard(day);
  const { schedule } = useSchedule(day);

  // Al entrar se ve lo que hay: lo registrado o, si no hay nada, lo que falta
  const tab = chosen ?? (transfers.length ? 'done' : 'plan');
  const pending = board && schedule && loaded && day === today ? porTrasbordar(board.orders, schedule.truckOrders, transfers, plans) : null;
  const pendingOrders = pending ? pending.unassigned.length + pending.groups.reduce((sum, { orders }) => sum + orders.length, 0) : null;
  const visible = transfers.filter(item => buscarPersonas([{ id: item.id, name: [item.from.plate, item.from.plate.replace('-', ''), receptorDe(item), item.from.driver, item.to?.driver ?? '',
    MOTIVOS[item.reason], ...item.orders.flatMap(order => [order.number ?? '', order.client ?? ''])].join(' ') }], search).length > 0).sort((a, b) => b.at.localeCompare(a.at));
  const current = transfers.find(({ id }) => id === opened);
  const canCreate = ready && !!board && !!schedule;
  function showPeriod(start: string, end: string) {
    setChosen('done');
    setFrom(start);
    setTo(end);
  }
  function presetOf(group: PorTrasbordar) {
    const first = group.orders.map(order => previstoDe(order, plans)).find(plan => plan?.to);
    // Solo se marcan los que van al mismo destino; el resto se registra aparte
    const same = first ? group.orders.filter(order => { const plan = previstoDe(order, plans); return plan?.to === first.to && plan?.agency === first.agency; }) : group.orders;
    return { orders: same.map(({ id_pedido: id }) => id), type: first?.to ?? 'CLIENTE' as const, agency: first?.agency ?? null };
  }
  const register = <button type="button" className="dispatch-btn dispatch-btn--primary" aria-haspopup="dialog" disabled={!canCreate}
    title={ready || !loaded ? undefined : 'Falta activar los trasbordos en la base de datos'} onClick={() => setCreating('libre')}>Registrar trasbordo</button>;
  const empty = (icon: string, title: string, text: string) => <div className="transfer-empty"><i className={'pi ' + icon} aria-hidden="true" /><h2>{title}</h2><p>{text}</p></div>;

  return <section className="dispatch">
    <header className="dispatch-head">
      <div><p className="dispatch-eyebrow">Distribución / Trasbordos</p><h1>Trasbordos</h1></div>
      <div className="dispatch-head__actions">{register}</div>
    </header>
    <div className="dispatch-order">
      {(error || boardError) && <p className="dispatch-message dispatch-message--error" role="alert">{error || boardError}</p>}
      {loaded && !ready && <p className="dispatch-order__notice" role="status">Todavía no se puede registrar: falta activar los trasbordos en la base de datos.</p>}
      <div className="transfer-head">
        <div className="dispatch-tabs transfer-tabs" role="tablist" aria-label="Trasbordos">
          <button type="button" role="tab" aria-selected={tab === 'plan'} className={tab === 'plan' ? 'is-active' : ''} onClick={() => setChosen('plan')}>Por trasbordar hoy {pendingOrders !== null && <span className="dispatch-count">{pendingOrders}</span>}</button>
          <button type="button" role="tab" aria-selected={tab === 'done'} className={tab === 'done' ? 'is-active' : ''} onClick={() => setChosen('done')}>Registrados {loaded && tab === 'done' && <span className="dispatch-count">{transfers.length}</span>}</button>
        </div>
        {tab === 'done' && <div className="transfer-period">
          <label>Del<input type="date" aria-label="Desde" value={from} max={to} onChange={event => { if (event.target.value && event.target.value <= to) showPeriod(event.target.value, to); }} /></label>
          <label>al<input type="date" aria-label="Hasta" value={to} min={from} max={today} onChange={event => { if (event.target.value && event.target.value >= from && event.target.value <= today) showPeriod(from, event.target.value); }} /></label>
        </div>}
      </div>

      {tab === 'plan' ? !pending || !board || !schedule ? !error && !boardError && <p className="dispatch-empty" role="status">Cargando pedidos…</p>
        : pendingOrders ? <PlannedTransfers {...pending} vehicles={board.vehicles} schedule={schedule} plans={plans} onPlan={setPlanning} onRegister={setCreating} onOpenOrders={() => navigate('/distribucion/asignacion')} onOpenDispatch={() => navigate('/distribucion/despacho')} />
          : empty('pi-check', 'No falta trasbordar nada', 'Aquí aparecen los pedidos con ruta de trasbordos. Si dos camiones se juntan en plena ruta, usa «Registrar trasbordo».')
        : <>
          {!loaded && !error && <p className="dispatch-empty" role="status">Cargando trasbordos…</p>}
          {transfers.length > 1 && <input type="search" className="dispatch-day__search" aria-label="Buscar placa, persona, pedido o cliente" placeholder="Buscar placa, persona, pedido o cliente…" value={search} onChange={event => setSearch(event.target.value)} />}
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
          </table> : loaded && ready && (transfers.length ? <p className="dispatch-empty">Ningún trasbordo coincide con la búsqueda.</p>
            : empty('pi-arrow-right-arrow-left', 'Sin trasbordos en este periodo', 'Registra uno cuando un camión le pase pedidos a otro, al camión del cliente o a una agencia. Los choferes envían las fotos desde la app.'))}
        </>}
    </div>
    {planning && board && <PlanDialog plate={board.vehicles.find(({ id_vehiculo: id }) => id === planning.vehicleId)?.placa.trim() ?? ''} orders={planning.orders} plans={plans} onSaved={reload} onClose={() => setPlanning(null)} />}
    {creating && board && schedule && <TransferDialog date={day} orderId={creating === 'libre' ? null : creating.orderId} preset={creating === 'libre' ? undefined : presetOf(creating)}
      orders={board.orders} vehicles={board.vehicles} departures={schedule.departures} truckOrders={schedule.truckOrders} transfers={transfers}
      onSaved={id => { setCreating(null); setOpened(id); reload(); }} onClose={() => setCreating(null)} />}
    {current && <TransferDetail key={current.id} transfer={current} onChanged={reload} onClose={() => setOpened(null)} />}
  </section>;
}
