import { useEffect, useRef, useState, type FormEvent } from 'react';
import { askConfirmation, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useSession } from '../../acceso/contexto/SessionContext';
import { createOrders, fetchSchedule, fetchStaff, removeDeparture, reopenTruck, saveDeparture } from '../servicios/schedule.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import { useTransfers } from '../hooks/useTransfers';
import type { Departure, Person, Staff, TruckOrder } from '../tipos/schedule.types';
import { viajePrevisto } from '../utilidades/cumplimiento';
import { pedidosPorViaje } from '../utilidades/orden-camion';
import { estadoSalida } from '../utilidades/estado-salida';
import { clientOf, faltanPesar, kg, porPesar, previousKg, productsOf, routeLabel, totalKg } from '../utilidades/order-labels';
import { etiquetaDe, historialDe, horaTrasbordo } from '../utilidades/trasbordos';
import { PersonPicker } from './PersonPicker';
import { PlanDialog } from './PlanDialog';
import { TransferDetail } from './TransferDetail';
import { TransferDialog } from './TransferDialog';
import { TruckPicker } from './TruckPicker';

const CLOSE_MS = 180;
const shortDate = (date: string) => date.split('-').reverse().join('/');

/** Hora, chofer, auxiliar y pedidos de un viaje. Con su orden generada queda solo para verla, hasta reabrirla. */
export function DepartureDialog({ date, vehicleId, departureId, departures, vehicles, ordersOf, truckOrders, truckOrdersReady, ready, returnReady, tripsReady, onSaved, onClose }: {
  /** departureId null = un viaje nuevo. */
  date: string; vehicleId: number | null; departureId: number | null; departures: Departure[]; vehicles: Vehicle[]; ordersOf: (vehicleId: number) => Order[];
  truckOrders: TruckOrder[]; truckOrdersReady: boolean; ready: boolean; returnReady: boolean; tripsReady: boolean; onSaved: () => void; onClose: () => void;
}) {
  const isAdmin = Boolean(useSession().user?.canEdit);
  const [saved] = useState(() => departures.find(item => item.id === departureId));
  const [truck, setTruck] = useState(vehicleId);
  const [time, setTime] = useState(saved?.time ?? '');
  const [back, setBack] = useState(saved?.returnTime ?? '');
  const [driver, setDriver] = useState<Person | undefined>(saved?.driver);
  const [assistant, setAssistant] = useState<Person | undefined>(saved?.assistant ?? undefined);
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { ready: canTransfer, transfers, plans, reload: reloadTransfers } = useTransfers(date);
  const [extra, setExtra] = useState<'plan' | 'transfer' | null>(null);
  const [transferId, setTransferId] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    let active = true;
    fetchStaff().then(people => { if (active) setStaff(people); }, (failure: Error) => { if (active) setError(failure.message); });
    return () => { active = false; clearTimeout(leaving.current); };
  }, []);
  function close() {
    if (leaving.current) return;
    leaving.current = setTimeout(onClose, CLOSE_MS);
    dialog.current?.close();
  }

  const vehicle = vehicles.find(item => item.id_vehiculo === truck);
  const plate = vehicle?.placa ?? saved?.plate ?? '';
  const others = departures.filter(item => item.vehicleId !== truck);
  /** Los demás viajes de este camión ese día. */
  const siblings = truck === null ? [] : departures.filter(item => item.vehicleId === truck && item.id !== departureId);
  const order = truckOrders.find(item => item.departureId === departureId);
  const own = truck === null ? [] : departures.filter(item => item.vehicleId === truck).sort((a, b) => a.time.localeCompare(b.time));
  const { byTrip, loose } = pedidosPorViaje(own, truck === null ? [] : ordersOf(truck), truckOrders.filter(item => item.vehicleId === truck));
  const load = saved ? byTrip.get(saved.id) ?? [] : loose;
  const locked = saving || !!order;
  /** Trasbordos de esta orden: los que entregó y los que recibió. */
  const moves = order ? transfers.filter(item => !item.cancelled && (item.from.orderId === order.id || item.to?.orderId === order.id)) : [];
  const opened = transfers.find(({ id }) => id === transferId);
  /** Sin los que ya se llevó el cliente o la agencia. */
  const aboard = load.filter(item => !historialDe(transfers, item.id_pedido).some(({ to }) => !to));
  const changed = !!saved && (time !== saved.time || (back || null) !== saved.returnTime || driver?.id !== saved.driver.id || assistant?.id !== saved.assistant?.id);
  const tripNumber = siblings.filter(item => time ? item.time < time : true).length + 1;
  const crossed = time ? siblings.find(item => item.time === time || (item.time < time && item.returnTime && (item.returnTime <= item.time || item.returnTime > time))
    || (item.time > time && back && (back <= time || back > item.time))) : undefined;
  const available = vehicles.filter(item => item.activo && !item.placa.toUpperCase().startsWith('CEL-') && (tripsReady || !others.some(other => other.vehicleId === item.id_vehiculo)));
  /** Placa del otro camión donde ya está esa persona ese día. */
  const busyIn = (id: number) => others.find(item => item.driver.id === id || item.assistant?.id === id)?.plate;
  const note = ({ id }: Person) => busyIn(id) && 'Ya en ' + busyIn(id);
  const people = (role: Staff['role']) => (staff ?? []).filter(person => person.role === role);
  const repeated = [driver, assistant].flatMap(person => person && busyIn(person.id) ? [{ name: person.name, plate: busyIn(person.id) }] : []);
  const clients = new Set(load.map(order => order.id_cliente)).size;
  const complete = truck !== null && Boolean(time) && Boolean(driver);
  const status = estadoSalida(saved, truckOrdersReady && load.length > 0);
  /** Hay algo por guardar y pedidos que esperan su orden: se hacen las dos cosas juntas. */
  const orderable = truckOrdersReady && load.length > 0 && (!saved || changed);
  const trip = viajePrevisto(date, time, back);

  const tagOf = (item: Order) => { const tag = etiquetaDe(item, transfers, plans); return tag && <span className={'dispatch-tag dispatch-tag--' + tag.tone} title={tag.title}>{tag.label}</span>; };

  async function run(action: () => Promise<void>, done: string) {
    setSaving(true);
    setError('');
    try {
      await action();
      notifySuccess(done, plate + (time ? ' · ' + time : ''));
      onSaved();
      close();
    } catch (failure) {
      setError((failure as Error).message);
      setSaving(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (truck === null || !time || !driver) return;
    if (back === time) return setError('La hora de retorno debe ser distinta de la de salida.');
    void run(() => saveDeparture({ date, vehicleId: truck, departureId: saved?.id ?? null, time, returnTime: back || null, driverId: driver.id, assistantId: assistant?.id ?? null }),
      saved ? 'Salida actualizada' : 'Salida programada');
  }
  async function remove() {
    if (truck === null || !saved || !(await askConfirmation({ danger: true, title: `¿Quitar el viaje de las ${saved.time} de ${plate}?`, confirmLabel: 'Sí, quitar',
      text: 'El camión conserva sus pedidos; solo se quitan la hora, el chofer y el auxiliar de este viaje.' }))) return;
    void run(() => removeDeparture(date, truck, saved.id), 'Salida quitada');
  }

  const askOrder = () => askConfirmation({ title: `¿Generar la orden de ${plate}?`, confirmLabel: 'Sí, generar',
    text: `Sale a las ${time} con ${load.length === 1 ? '1 pedido' : load.length + ' pedidos'} (${totalKg(load)}${faltanPesar(load)}) y ${driver?.name}${assistant ? ' y ' + assistant.name : ', sin auxiliar'}. El chofer los recibirá en la app y el camión ya no aceptará más pedidos.` });
  async function confirm() {
    if (truck === null || !saved || !(await askOrder())) return;
    void run(() => createOrders(date, [{ vehicleId: truck, departureId: saved.id, orders: load.map(({ id_pedido: id }) => id) }]), 'Orden generada');
  }
  /** Guarda la salida y genera su orden de una vez. */
  async function saveAndOrder() {
    if (truck === null || !time || !driver) return;
    if (back === time) return setError('La hora de retorno debe ser distinta de la de salida.');
    if (!(await askOrder())) return;
    setSaving(true);
    setError('');
    try {
      await saveDeparture({ date, vehicleId: truck, departureId: saved?.id ?? null, time, returnTime: back || null, driverId: driver.id, assistantId: assistant?.id ?? null });
    } catch (failure) {
      setError((failure as Error).message);
      return setSaving(false);
    }
    try {
      const trip = (await fetchSchedule(date, AbortSignal.timeout(20_000))).departures.find(item => item.vehicleId === truck && item.time === time);
      if (!trip) throw new Error('Ábrela otra vez y pulsa «Generar orden».');
      await createOrders(date, [{ vehicleId: truck, departureId: trip.id, orders: load.map(({ id_pedido: id }) => id) }]);
      notifySuccess('Orden generada', plate + ' · ' + time);
    } catch (failure) {
      notifyError('La salida se guardó, pero falta su orden', (failure as Error).message);
    }
    onSaved();
    close();
  }
  async function reopen() {
    if (!order || !(await askConfirmation({ title: `¿Reabrir la salida de ${plate}?`, confirmLabel: 'Sí, reabrir',
      text: `Saldrá de la orden ${order.number} y se podrá cambiar su horario, personal y pedidos. Úsalo solo en casos excepcionales: queda registrado quién la reabrió. Después habrá que generarle una orden nueva.` }))) return;
    void run(() => reopenTruck(order.id), 'Salida reabierta');
  }

  return <><dialog ref={dialog} className="dispatch-dialog dispatch-dialog--trip" aria-labelledby="programar-despacho" onClose={close}
    onCancel={event => { event.preventDefault(); close(); }}>
    <form className="dispatch-dialog__box" onSubmit={submit}>
      <header className="dispatch-form__head">
        <span className="dispatch-dialog__icon"><i className="pi pi-truck" aria-hidden="true" /></span>
        <div><h2 id="programar-despacho">{order ? 'Orden ' + order.number : 'Programar despacho'}</h2><p>{plate || 'Elige el vehículo'} · {shortDate(date)}{siblings.length > 0 && ' · Viaje ' + tripNumber}</p></div>
        <span className={'dispatch-tag ' + (order ? 'dispatch-tag--info' : status.complete ? 'dispatch-tag--loaded' : 'dispatch-tag--pending')}>{order ? 'Con orden' : status.label}</span>
        <button type="button" className="dispatch-dialog__close" aria-label="Cerrar" onClick={close}><i className="pi pi-times" aria-hidden="true" /></button>
      </header>
      <div className="dispatch-trip">
        <section>
          {vehicleId === null && <div className="dispatch-form__field"><span>Vehículo</span>
            <TruckPicker vehicles={available} value={vehicle} placeholder="Elegir camión" disabled={saving}
              onChange={item => setTruck(item?.id_vehiculo ?? null)} /></div>}
          <h3>Horario del viaje</h3>
          <div className="dispatch-trip__times">
            <label>Salida prevista<input type="time" required value={time} disabled={locked} onChange={event => setTime(event.target.value)} />
              <small>{shortDate(date)}</small></label>
            <label>Retorno previsto<input type="time" value={back} disabled={locked || !returnReady} aria-describedby="retorno-ayuda" onChange={event => setBack(event.target.value)} />
              <small id="retorno-ayuda">{!returnReady ? 'Todavía no está activado en la base de datos.'
                : trip ? shortDate(trip.returnDate) + (trip.returnDate === date ? '' : ' · al día siguiente') : 'Opcional. La hora real la marca la geocerca.'}</small></label>
          </div>
          <div className="dispatch-trip__line">
            <p>Salida<strong>{time || '--:--'}</strong></p>
            <div><span>{trip?.duration ?? 'Sin retorno previsto'}</span><i className="pi pi-truck" aria-hidden="true" /></div>
            <p>Retorno<strong>{back || '--:--'}</strong></p>
          </div>
          {crossed && <p className="dispatch-form__warn" role="status">{crossed.time === time ? `Este camión ya tiene un viaje a las ${time}.`
            : `Se cruza con el viaje de las ${crossed.time}${crossed.returnTime ? ' (retorno ' + crossed.returnTime + ')' : ''}.`}</p>}
        </section>
        <section>
          <h3>Personal asignado</h3>
          <div className="dispatch-trip__person"><i className="pi pi-user" aria-hidden="true" />
            <PersonPicker label="Chofer" placeholder={staff || error ? 'Escribe el nombre del chofer' : 'Cargando…'} people={people('chofer')}
              value={driver} disabled={locked || !staff} note={note} onChange={setDriver} /></div>
          <div className="dispatch-trip__person"><i className="pi pi-users" aria-hidden="true" />
            <PersonPicker label="Auxiliar" placeholder={staff || error ? 'Escribe el nombre del auxiliar' : 'Cargando…'} people={people('auxiliar')}
              value={assistant} disabled={locked || !staff} note={note} onChange={setAssistant} /></div>
          {repeated.map(person => <p key={person.name} className="dispatch-form__warn" role="status">{person.name} ya está en {person.plate} ese día. Puedes guardarlo si hará los dos viajes.</p>)}
        </section>
        <dl className="dispatch-trip__totals">
          <div><dd>{load.length}</dd><dt>{load.length === 1 ? 'Pedido' : 'Pedidos'}</dt></div>
          <div><dd>{clients}</dd><dt>{clients === 1 ? 'Cliente' : 'Clientes'}</dt></div>
          <div><dd>{totalKg(load)}</dd><dt>Peso neto</dt></div>
        </dl>
        {moves.length > 0 && <section><h3>Trasbordos</h3>
          <ul className="dispatch-trip__orders">{moves.map(item => <li key={item.id}>
            <span><strong>{item.from.orderId === order!.id ? item.to ? 'Pasó a ' + item.to.plate : 'Entregó a ' + (item.agency ?? item.plate) : 'Vino de ' + item.from.plate}</strong>
              <small>{horaTrasbordo(item.at)} · {item.orders.length === 1 ? '1 pedido' : item.orders.length + ' pedidos'}{item.missing.length > 0 && ' · Falta evidencia'}</small></span>
            <button type="button" className="dispatch-link" aria-haspopup="dialog" onClick={() => setTransferId(item.id)}>{item.missing.length ? 'Subir fotos' : 'Ver'}</button></li>)}</ul></section>}
        <section>
          <div className="transfer-form__title"><h3>Pedidos</h3>
            {canTransfer && aboard.length > 0 && <button type="button" className="dispatch-link" aria-haspopup="dialog" onClick={() => setExtra('plan')}>Marcar para trasbordo</button>}</div>
          {order ? <p className="dispatch-trip__hint">Orden generada por {order.confirmedBy}. Estos pedidos ya están cerrados{isAdmin ? '.' : '; solo un administrador puede reabrir la salida.'}</p>
            : siblings.length > 0 && <p className="dispatch-trip__hint">Los pedidos sin orden van en el primer viaje que siga abierto.</p>}
          {load.length > 0 ? <ul className="dispatch-trip__orders">{load.map(item => <li key={item.id_pedido}>
            <span><strong>{clientOf(item)}</strong>
              {productsOf(item).map((product, index) => <span key={index} className="dispatch-trip__product">{product}</span>)}
              <small>#{item.numero.trim()} · {routeLabel(item)}</small>{tagOf(item)}</span>
            <span className="dispatch-num"><strong>{porPesar(item) ? 'Por pesar' : kg(item.peso_neto)}</strong>
              {previousKg(item) && <small className="dispatch-changed" title="El peso cambió en el ERP después de cargarlo">Antes {previousKg(item)}</small>}</span>
          </li>)}</ul> : <p className="dispatch-trip__hint">{truck === null ? 'Elige un vehículo para ver sus pedidos.' : siblings.length ? 'Este viaje todavía no lleva pedidos.' : 'Este vehículo no lleva pedidos de esta fecha.'}</p>}
        </section>
      </div>
      {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
      <footer className="dispatch-trip__foot">
        {order ? <>{isAdmin && <button type="button" className="dispatch-btn" disabled={saving} onClick={() => void reopen()}>{saving ? 'Reabriendo…' : 'Reabrir salida'}</button>}
          {canTransfer && aboard.length > 0 && <button type="button" className="dispatch-btn dispatch-btn--primary" aria-haspopup="dialog" disabled={saving} onClick={() => setExtra('transfer')}>Registrar trasbordo</button>}</> : <>
          {saved && <button type="button" className="dispatch-btn dispatch-btn--link" disabled={saving || !ready} onClick={() => void remove()}>Quitar viaje</button>}
          <button type="submit" className={'dispatch-btn' + ((saved && !changed) || orderable ? '' : ' dispatch-btn--primary')} disabled={saving || !ready || !complete || (!!saved && !changed)}
            title={!ready ? 'Falta activar las órdenes de despacho en la base' : complete ? undefined : 'Completa vehículo, hora y chofer'}>
            {saving ? 'Guardando…' : saved ? 'Guardar cambios' : orderable ? 'Solo programar' : 'Programar despacho'}</button>
          {orderable && <button type="button" className="dispatch-btn dispatch-btn--primary" disabled={saving || !ready || !complete}
            title={complete ? undefined : 'Completa vehículo, hora y chofer'} onClick={() => void saveAndOrder()}>Generar orden</button>}
          {saved && !changed && <button type="button" className="dispatch-btn dispatch-btn--primary" disabled={saving || !truckOrdersReady || !load.length}
            title={!truckOrdersReady ? 'Falta activar las órdenes de despacho en la base' : load.length ? undefined : 'El viaje todavía no lleva pedidos'}
            onClick={() => void confirm()}>Generar orden</button>}
        </>}
      </footer>
    </form>
  </dialog>
    {extra === 'plan' && <PlanDialog plate={plate} orders={aboard} plans={plans} onSaved={reloadTransfers} onClose={() => setExtra(null)} />}
    {extra === 'transfer' && order && <TransferDialog date={date} orderId={order.id} orders={vehicles.flatMap(item => ordersOf(item.id_vehiculo))} vehicles={vehicles} departures={departures} truckOrders={truckOrders} transfers={transfers}
      onSaved={id => { setExtra(null); setTransferId(id); reloadTransfers(); onSaved(); }} onClose={() => setExtra(null)} />}
    {opened && <TransferDetail key={opened.id} transfer={opened} onChanged={() => { reloadTransfers(); onSaved(); }} onClose={() => setTransferId(null)} />}
  </>;
}
