import { useEffect, useId, useState, type FormEvent } from 'react';
import { notifySuccess } from '../../../compartido/alertas/alerts.store';
import { fetchStaff } from '../servicios/schedule.service';
import { fetchDistance, registerTransfer } from '../servicios/trasbordos.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import type { Departure, Person, Staff, TruckOrder } from '../tipos/schedule.types';
import type { Transfer, TransferReason, TransferType } from '../tipos/trasbordo.types';
import { clientOf, kg, porPesar, routeLabel } from '../utilidades/order-labels';
import { distancia, historialDe, LEJOS_M, MOTIVOS, RECEPTORES } from '../utilidades/trasbordos';
import { FloatingWindow } from './FloatingWindow';
import { PersonPicker } from './PersonPicker';
import { TruckPicker } from './TruckPicker';
import './dispatch-order.scss';
import './deliveries.scss';
import './transfers.scss';

/** Fecha y hora de Lima como la escribe el campo: AAAA-MM-DDTHH:MM. */
const enLima = (ms: number) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 16);
const DISTANCE_WAIT_MS = 400;

/** Registra que unos pedidos pasaron a otro vehículo. Las fotos las envían los choferes desde la app. */
export function TransferDialog({ date, orderId, preset, orders, vehicles, departures, truckOrders, transfers, onSaved, onClose }: {
  date: string;
  /** Orden de despacho de la que salen; null = se elige aquí. */
  orderId: number | null;
  /** Pedidos ya marcados, con quien los recibe si se sabe. */
  preset?: { orders: number[]; type: TransferType; agency: string | null };
  orders: Order[]; vehicles: Vehicle[]; departures: Departure[]; truckOrders: TruckOrder[]; transfers: Transfer[];
  onSaved: (id: number) => void; onClose: () => void;
}) {
  const form = useId();
  const [source, setSource] = useState(orderId);
  const [selected, setSelected] = useState<number[]>(preset?.orders ?? []);
  const [type, setType] = useState<TransferType>(preset?.type ?? 'PROPIO');
  const [reason, setReason] = useState<TransferReason>(RECEPTORES[preset?.type ?? 'PROPIO'].reason);
  const [note, setNote] = useState('');
  const [at, setAt] = useState(() => enLima(Date.now()));
  const [touched, setTouched] = useState(false);
  const [truck, setTruck] = useState<number | null>(null);
  const [trip, setTrip] = useState<number | null>(null);
  const [driver, setDriver] = useState<Person>();
  const [assistant, setAssistant] = useState<Person>();
  /** Se pidió cambiar el personal del viaje programado. */
  const [changing, setChanging] = useState(false);
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [plate, setPlate] = useState('');
  const [receiver, setReceiver] = useState('');
  const [document, setDocument] = useState('');
  const [agency, setAgency] = useState(preset?.agency ?? '');
  const [voucher, setVoucher] = useState('');
  const [meters, setMeters] = useState<number | null | undefined>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const plateOf = (id: number) => vehicles.find(item => item.id_vehiculo === id)?.placa.trim() ?? departures.find(item => item.vehicleId === id)?.plate ?? '';
  const origin = truckOrders.find(({ id }) => id === source);
  // Lo que ya se llevó el cliente o la agencia terminó ahí
  const available = origin ? orders.filter(order => order.id_vehiculo === origin.vehicleId && origin.orderIds.includes(order.id_pedido)
    && !historialDe(transfers, order.id_pedido).some(({ to }) => !to)) : [];
  const chosen = selected.filter(id => available.some(order => order.id_pedido === id));
  const target = vehicles.find(item => item.id_vehiculo === truck);
  const targetOrders = truckOrders.filter(({ vehicleId }) => vehicleId === truck);
  const targetOrder = targetOrders.find(({ id }) => id === trip) ?? targetOrders.at(-1);
  /** Viaje ya programado que todavía no tiene orden. */
  const draft = targetOrder ? undefined : departures.find(item => item.vehicleId === truck);
  /** Pedidos del que recibe que aún no están en ninguna orden: hay que ordenarlos antes o quedarían fuera. */
  const unordered = targetOrder || truck === null ? 0 : orders.filter(order => order.id_vehiculo === truck).length;
  /** Viaje del que sale el personal: el de su orden o el que ya tiene programado. */
  const crew = targetOrder ? departures.find(({ id }) => id === targetOrder.departureId) : draft;
  const needsCrew = type === 'PROPIO' && truck !== null && !targetOrder && !unordered && (!draft || changing);

  useEffect(() => {
    if (!needsCrew || staff) return;
    let active = true;
    fetchStaff().then(people => { if (active) setStaff(people); }, (failure: Error) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [needsCrew, staff]);
  useEffect(() => { setChanging(false); setDriver(draft?.driver); setAssistant(draft?.assistant ?? undefined); }, [truck, draft?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const from = origin?.vehicleId;
  useEffect(() => {
    setMeters(undefined);
    if (type !== 'PROPIO' || truck === null || from === undefined || !at) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchDistance(from, truck, new Date(at + ':00-05:00').toISOString(), controller.signal).then(result => setMeters(result.meters), () => undefined);
    }, DISTANCE_WAIT_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [type, truck, from, at]);

  function chooseType(next: TransferType) {
    setType(next);
    setReason(RECEPTORES[next].reason);
  }
  const toggle = (id: number) => setSelected(chosen.includes(id) ? chosen.filter(item => item !== id) : [...chosen, id]);
  const problem = !origin ? 'Elige de qué camión salen los pedidos.' : !chosen.length ? 'Marca los pedidos que pasaron.'
    : type === 'PROPIO' && truck === null ? 'Elige el camión que recibe.' : unordered ? 'Crea primero la orden de despacho del camión que recibe.'
      : needsCrew && !driver ? 'Elige el chofer del camión que recibe.'
        : type === 'CLIENTE' && !(plate.trim() && receiver.trim() && document.trim()) ? 'Completa la placa, el nombre y el DNI de quien recibe.'
          : type === 'AGENCIA' && !agency.trim() ? 'Escribe el nombre de la agencia.' : reason === 'OTRO' && !note.trim() ? 'Escribe el detalle del motivo.' : !at ? 'Indica la hora.' : '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (problem) return setError(problem);
    setSaving(true);
    setError('');
    const outside = type !== 'PROPIO';
    try {
      const { id } = await registerTransfer({
        orderId: origin!.id, date, orders: chosen, type, reason, note: note.trim() || null,
        // Sin tocar la hora vale el momento en que se guarda
        at: touched ? new Date(at + ':00-05:00').toISOString() : null,
        truck: outside ? null : targetOrder ? { orderId: targetOrder.id }
          : { vehicleId: truck!, time: draft?.time ?? at.slice(11), driverId: driver!.id, assistantId: assistant?.id ?? null, departureId: draft?.id ?? null },
        plate: outside ? plate.trim() || null : null, receiver: outside ? receiver.trim() || null : null, document: outside ? document.trim() || null : null,
        agency: type === 'AGENCIA' ? agency.trim() : null, voucher: type === 'AGENCIA' ? voucher.trim() || null : null,
      });
      notifySuccess('Trasbordo registrado', `${chosen.length === 1 ? '1 pedido' : chosen.length + ' pedidos'} de ${plateOf(origin!.vehicleId)}. Los choferes envían las fotos desde la app.`);
      onSaved(id);
    } catch (failure) {
      setError((failure as Error).message);
      setSaving(false);
    }
  }

  return <FloatingWindow title="Registrar trasbordo" subtitle={(origin ? plateOf(origin.vehicleId) + ' · ' + origin.number + ' · ' : '') + date.split('-').reverse().join('/')} icon="pi pi-arrow-right-arrow-left"
    className="transfer-window" onClose={onClose} footer={<button type="submit" form={form} className="dispatch-btn dispatch-btn--primary" disabled={saving}>
      {saving ? 'Guardando…' : 'Registrar trasbordo' + (chosen.length ? ` (${chosen.length})` : '')}</button>}>
    <form id={form} className="dispatch-trip transfer-form" onSubmit={event => void submit(event)} noValidate>
      {orderId === null && <section>
        <label>Camión que entrega<select value={source ?? ''} disabled={saving} onChange={event => { setSource(Number(event.target.value) || null); setSelected([]); setTruck(null); }}>
          <option value="">Elegir camión</option>
          {truckOrders.map(item => <option key={item.id} value={item.id}>{plateOf(item.vehicleId)} · {item.number}</option>)}
        </select></label>
        {!truckOrders.length && <p className="dispatch-trip__hint">Ningún camión tiene orden de despacho en esta fecha.</p>}
      </section>}
      {origin && <section>
        <div className="transfer-form__title"><h3>¿Qué pedidos pasaron?</h3>
          {available.length > 1 && <button type="button" className="dispatch-link" disabled={saving} onClick={() => setSelected(chosen.length === available.length ? [] : available.map(({ id_pedido: id }) => id))}>
            {chosen.length === available.length ? 'Quitar todos' : 'Marcar todos'}</button>}</div>
        {available.length ? <ul className="transfer-orders">{available.map(order => <li key={order.id_pedido}><label>
          <input type="checkbox" checked={chosen.includes(order.id_pedido)} disabled={saving} onChange={() => toggle(order.id_pedido)} />
          <span><strong>{clientOf(order)}</strong><small>#{order.numero.trim()} · {routeLabel(order)}</small></span>
          <span className="dispatch-num">{porPesar(order) ? 'Por pesar' : kg(order.peso_neto)}</span></label></li>)}</ul>
          : <p className="dispatch-trip__hint">Este camión ya no tiene pedidos que pasar.</p>}
      </section>}
      <section>
        <h3>¿Quién recibe?</h3>
        <div className="transfer-types" role="radiogroup" aria-label="Quién recibe">{(Object.keys(RECEPTORES) as TransferType[]).map(key => <label key={key} className={type === key ? 'is-selected' : ''}>
          <input type="radio" name="receptor" checked={type === key} disabled={saving} onChange={() => chooseType(key)} />
          <i className={RECEPTORES[key].icon} aria-hidden="true" /><span><strong>{RECEPTORES[key].label}</strong><small>{RECEPTORES[key].detail}</small></span></label>)}</div>

        {type === 'PROPIO' && <>
          <div className="dispatch-form__field"><span>Camión que recibe</span>
            <TruckPicker vehicles={vehicles.filter(item => item.activo && item.id_vehiculo !== from && !item.placa.toUpperCase().startsWith('CEL-'))} value={target} placeholder="Elegir camión"
              disabled={saving || !origin} onChange={item => { setTruck(item?.id_vehiculo ?? null); setTrip(null); }} /></div>
          {targetOrders.length > 1 && <label>¿En cuál de sus viajes?<select value={targetOrder?.id} disabled={saving} onChange={event => setTrip(Number(event.target.value))}>
            {targetOrders.map(item => <option key={item.id} value={item.id}>{item.number} · sale {departures.find(({ id }) => id === item.departureId)?.time}</option>)}</select></label>}
          {crew && !unordered && !changing && <dl className="delivery-crew transfer-auto">
            <div><dt>Chofer</dt><dd>{crew.driver.name}</dd></div>
            <div><dt>Auxiliar</dt><dd>{crew.assistant?.name ?? 'Sin auxiliar'}</dd></div>
            <p>{targetOrder ? `Los pedidos entran en su orden ${targetOrder.number}.` : `Ya está programado para las ${crew.time}. Se creará su orden con estos pedidos.`}
              {!targetOrder && <button type="button" className="dispatch-link" disabled={saving} onClick={() => setChanging(true)}>Cambiar personal</button>}</p></dl>}
          {unordered > 0 && <p className="dispatch-form__warn" role="status">{target?.placa} lleva {unordered === 1 ? '1 pedido' : unordered + ' pedidos'} sin orden de despacho. Créala primero en Despacho y vuelve aquí.</p>}
          {needsCrew && <><p className="dispatch-form__warn" role="status">{changing ? 'Elige quién irá en este viaje.' : `${target?.placa} no está programado este día. Elige su chofer y auxiliar: se le creará su orden con estos pedidos.`}</p>
            <PersonPicker label="Chofer" placeholder={staff ? 'Escribe el nombre del chofer' : 'Cargando…'} people={(staff ?? []).filter(({ role }) => role === 'chofer')} value={driver} disabled={saving || !staff} note={() => undefined} onChange={setDriver} />
            <PersonPicker label="Auxiliar (opcional)" placeholder={staff ? 'Escribe el nombre del auxiliar' : 'Cargando…'} people={(staff ?? []).filter(({ role }) => role === 'auxiliar')} value={assistant} disabled={saving || !staff} note={() => undefined} onChange={setAssistant} /></>}
          {truck !== null && origin && meters !== undefined && <p className={meters !== null && meters <= LEJOS_M ? 'dispatch-trip__hint' : 'dispatch-form__warn'} role="status">
            {meters === null ? 'Falta el GPS de alguno de los dos camiones a esa hora: no se puede comprobar que se juntaron.'
              : meters <= LEJOS_M ? `Según el GPS, los camiones están juntos (a ${distancia(meters)}).` : `Según el GPS, los camiones están a ${distancia(meters)}. Revisa la hora o el camión; puedes continuar.`}</p>}
        </>}
        {type === 'AGENCIA' && <div className="transfer-form__fields">
          <label>Agencia<input type="text" maxLength={150} value={agency} disabled={saving} onChange={event => setAgency(event.target.value)} /></label>
          <label>N.º de comprobante<input type="text" maxLength={60} value={voucher} disabled={saving} onChange={event => setVoucher(event.target.value)} /></label></div>}
        {type !== 'PROPIO' && <div className="transfer-form__fields">
          <label>{type === 'CLIENTE' ? 'Placa del camión' : 'Placa (opcional)'}<input type="text" maxLength={15} autoCapitalize="characters" value={plate} disabled={saving} onChange={event => setPlate(event.target.value.toUpperCase())} /></label>
          <label>{type === 'CLIENTE' ? 'DNI de quien recibe' : 'DNI (opcional)'}<input type="text" maxLength={20} inputMode="numeric" value={document} disabled={saving} onChange={event => setDocument(event.target.value)} /></label>
          <label className="is-wide">{type === 'CLIENTE' ? 'Nombre de quien recibe' : 'Nombre de quien recibe (opcional)'}<input type="text" maxLength={150} value={receiver} disabled={saving} onChange={event => setReceiver(event.target.value)} /></label></div>}
      </section>
      <section>
        <div className="transfer-form__fields">
          <label>Motivo<select value={reason} disabled={saving} onChange={event => setReason(event.target.value as TransferReason)}>
            {(Object.keys(MOTIVOS) as TransferReason[]).map(key => <option key={key} value={key}>{MOTIVOS[key]}</option>)}</select></label>
          <label>Hora del trasbordo<input type="datetime-local" value={at} max={enLima(Date.now())} disabled={saving} onChange={event => { setAt(event.target.value); setTouched(true); }} /></label>
          <label className="is-wide">{reason === 'OTRO' ? 'Detalle' : 'Detalle (opcional)'}<input type="text" maxLength={500} value={note} disabled={saving} onChange={event => setNote(event.target.value)} /></label>
        </div>
      </section>
      {error && <p className="dispatch-form__warn transfer-form__error" role="alert">{error}</p>}
    </form>
  </FloatingWindow>;
}
