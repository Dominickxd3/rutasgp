import { useEffect, useMemo, useRef, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { useLocation, useOutletContext } from 'react-router-dom';
import { askConfirmation, notify, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useSession } from '../../acceso/contexto/SessionContext';
import { DateFilter } from '../componentes/DateFilter';
import { AssignedTrucks } from '../componentes/AssignedTrucks';
import { DepartureDialog } from '../componentes/DepartureDialog';
import { OrderRow } from '../componentes/OrderRow';
import { PlaceDialog } from '../componentes/PlaceDialog';
import { WeekCalendar } from '../componentes/WeekCalendar';
import { TruckPicker } from '../componentes/TruckPicker';
import { usePlaces } from '../hooks/usePlaces';
import { useSchedule } from '../hooks/useSchedule';
import { useTransfers } from '../hooks/useTransfers';
import { dispatchRequest, SinRespuesta } from '../servicios/dispatch.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import { guardarBorrador, leerBorrador } from '../utilidades/borrador-carga';
import { hoyEnLima, ultimoDia } from '../utilidades/dispatch-format';
import { camionesCerrados, camionesSinOrden } from '../utilidades/orden-camion';
import { faltanPesar, porPesar, totalKg } from '../utilidades/order-labels';
import { coincideLugar, contarLugares, mismoLocal } from '../utilidades/puntos';
import { etiquetaDe, previstoDe } from '../utilidades/trasbordos';
import './dispatch.scss';

type Cancelled = {
  id_pedido_erp: number; numero: string; placa_anterior: string | null; notificacion: string;
  fecha_deteccion_utc?: string | null;
};
type Board = { orders: Order[]; vehicles: Vehicle[]; cancelled: Cancelled[];
  /** false = la base todavía rechaza asignar un pedido sin peso. */
  unweighedReady: boolean };
// Lo que ya tiene camión no sale en la lista: se ve y se cambia en Asignados
type View = 'pending' | 'assigned' | 'cancelled';

type LayoutContext = { mapVisible?: boolean; toggleMap?: () => void } | undefined;

const MAX_SELECTION = 100;
/** Con la red caída a medias, una carga podría esperar sin fin. */
const SAVE_TIMEOUT_MS = 45_000;
const formatDateTime = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
/** Una carga que se quedó sin respuesta: al volver la conexión se revisa si llegó a guardarse. */
type Interrupted = { orders: number[]; vehicle: number | null; count: string };

const still = (count: number) => count === 1 ? '1 pedido sigue marcado' : count + ' pedidos siguen marcados';

export function OrderAssignmentPage() {
  const layout = useOutletContext<LayoutContext>();
  const username = useSession().user?.username ?? '';
  const [draft] = useState(() => leerBorrador(username));
  const [date, setDate] = useState(() => draft?.date ?? hoyEnLima());
  const [board, setBoard] = useState<Board>();
  const [portfolio, setPortfolio] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<View>('pending');
  // Desde el aviso de un pedido anulado se llega directo a esa pestaña, también si ya se estaba aquí
  const location = useLocation();
  const requested = (location.state as { view?: View } | null)?.view;
  useEffect(() => { if (requested) setView(requested); }, [location.key, requested]);
  // Lo marcado por asignar no se mezcla con lo marcado dentro de un camión
  const [toLoad, setToLoad] = useState<number[]>(draft?.orders ?? []);
  const [toMove, setToMove] = useState<number[]>([]);
  const [loadTruck, setLoadTruck] = useState(draft?.truck ?? '');
  const [moveTruck, setMoveTruck] = useState('');
  const [marked, setSelection, truck, setTruck] = view === 'pending'
    ? [toLoad, setToLoad, loadTruck, setLoadTruck] as const : [toMove, setToMove, moveTruck, setMoveTruck] as const;
  const [onlySelected, setOnlySelected] = useState(false);
  const recovered = useRef(draft);
  const interrupted = useRef<Interrupted | null>(null);
  const [generation, setGeneration] = useState(0);
  const { schedule, reload: reloadSchedule } = useSchedule(date);
  /** Camión al que se le crea la orden de despacho. */
  const [orderTruck, setOrderTruck] = useState<number | null>(null);
  const { places, ready: canChoosePlace, reload: reloadPlaces } = usePlaces(date);
  const { transfers, plans } = useTransfers(date);
  const [onlyTransfer, setOnlyTransfer] = useState(false);
  const [placeOf, setPlaceOf] = useState<number | null>(null);
  useCambios(['pedidos'], () => setGeneration((current) => current + 1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  // Si se recarga la página o se apaga el equipo, lo marcado sigue ahí
  useEffect(() => { guardarBorrador(username, { date, orders: toLoad, truck: loadTruck }); }, [username, date, toLoad, loadTruck]);

  /** Primera lectura tras un corte o una recarga: dice qué pasó con lo que se estaba haciendo. */
  function reportRecovery(orders: Order[]) {
    const pending = interrupted.current;
    interrupted.current = null;
    if (pending) {
      const saved = pending.orders.every(id => orders.some(order => order.id_pedido === id && order.id_vehiculo === pending.vehicle));
      if (saved) {
        setToMove([]);
        notifySuccess('La carga sí se guardó', `${pending.count}: el servidor la recibió antes del corte.`);
      } else notify({ tone: 'warning', title: 'La carga no se guardó', text: `Volvió la conexión. ${still(pending.orders.length)}: revisa y confirma otra vez.` });
    } else if (recovered.current) {
      const kept = recovered.current.orders.filter(id => orders.some(order => order.id_pedido === id && order.id_vehiculo === null)).length;
      if (kept) notify({ tone: 'info', title: 'Recuperamos lo que marcaste', text: `${still(kept)} y sin confirmar.` });
    }
    recovered.current = null;
  }

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const result = await dispatchRequest<Board>( '?date=' + encodeURIComponent(date), { signal: controller.signal });
        if (!controller.signal.aborted) {
          // Los vehículos CEL-xxxx son los propios celulares (solo guardan su recorrido para
          // compararlo con el camión); no cargan pedidos, así que no se ofrecen aquí.
          // Se conservan solo si por algún motivo ya tienen pedidos a bordo.
          setBoard({ ...result, vehicles: result.vehicles.filter(vehicle =>
            !vehicle.placa.toUpperCase().startsWith('CEL-') || vehicle.pedidos_a_bordo > 0) });
          const loadable = new Map(result.orders.filter(order => order.puede_cargar).map(order => [order.id_pedido, order]));
          // Si otra persona ya le puso camión, se desmarca
          setToLoad(current => current.filter(id => loadable.get(id)?.id_vehiculo === null));
          setToMove(current => current.filter(id => loadable.has(id)));
          reportRecovery(result.orders);
          setError('');
          setUpdatedAt(new Date());
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 15_000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [date, generation]);

  // En Asignados se conservan los camiones mientras llega el otro día: así la ventana abierta no se cierra
  function changeDate(next: string) {
    // El calendario no ofrece más días, pero sí se pueden escribir
    if (saving || next > ultimoDia()) return;
    setDate(next);
    setBoard(current => current && view === 'assigned' ? { ...current, orders: [], cancelled: [] } : undefined);
    setToLoad([]);
    setToMove([]);
    interrupted.current = null;
    recovered.current = null;
    setUpdatedAt(null);
  }

  // Lo que ya va en la orden confirmada de un camión no se marca: antes se reabre la orden en Despacho
  const closed = useMemo(() => schedule ? camionesCerrados(schedule) : new Map<number, string>(), [schedule]);
  const orders = useMemo(() => {
    const locked = new Set(schedule?.truckOrders.flatMap(({ orderIds }) => orderIds));
    return (board?.orders ?? []).map(order => locked.has(order.id_pedido) ? { ...order, puede_cargar: false } : order);
  }, [board, schedule]);
  // Sin orden no hay conductor ni auxiliar, y el chofer no recibe los pedidos
  const missing = useMemo(() => schedule?.truckOrdersReady ? camionesSinOrden(orders, schedule.truckOrders) : new Map<number, number>(), [orders, schedule]);
  const pendingOrders = orders.filter(order => order.id_vehiculo === null);
  const selection = marked;
  // La cartera es el supervisor del pedido en el ERP
  const portfolios = useMemo(() => {
    const names = new Map<string, string>();
    for (const order of board?.orders ?? []) {
      const code = order.supervisor?.trim();
      const name = order.supervisor_nombre?.trim();
      if (order.id_vehiculo === null && code && (name || !names.has(code))) names.set(code, name || 'Código ' + code);
    }
    return [...names].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [board]);
  const term = search.trim().toLocaleLowerCase('es');
  const matches = (order: Order) => !term || [order.numero, order.cliente_nombre, order.productos, order.placa]
    .some(value => value?.toLocaleLowerCase('es').includes(term)) || coincideLugar(places?.get(order.id_pedido), term);
  const showSelected = onlySelected && selection.length > 0;
  const visible = pendingOrders.filter(order => showSelected ? selection.includes(order.id_pedido)
    : (!portfolio || order.supervisor?.trim() === portfolio) && (!onlyTransfer || previstoDe(order, plans)) && matches(order));
  const toTransfer = pendingOrders.filter(order => previstoDe(order, plans)).length;
  // Quien busca un pedido ya cargado debe saber en qué camión está
  const loaded = term && !showSelected ? orders.filter(order => order.id_vehiculo !== null && matches(order)) : [];
  const loadedPlates = [...new Set(loaded.map(order => order.placa))];
  const selectedOrders = orders.filter(order => selection.includes(order.id_pedido));
  const previous = selectedOrders[0]?.id_vehiculo ?? null;
  const sameSource = selectedOrders.every(order => order.id_vehiculo === previous);
  const selectable = visible.filter(order => order.puede_cargar);
  const activeVehicles = board?.vehicles.filter(vehicle => vehicle.activo) ?? [];
  // Un camión no se ofrece como destino de lo que ya lleva
  const selectedTruck = activeVehicles.find(vehicle => String(vehicle.id_vehiculo) === truck && vehicle.id_vehiculo !== previous && !closed.has(vehicle.id_vehiculo));
  const allVisibleSelected = selectable.length > 0 && selectable.every(order => selection.includes(order.id_pedido));
  const previousPlate = selectedOrders[0]?.placa ?? null;

  // Lo marcado por asignar se conserva al ir a otra pestaña
  function openView(next: View) {
    setView(next);
    setToMove([]);
    setMoveTruck('');
    setOnlySelected(false);
  }

  function toggle(order: Order) {
    if (saving || !order.puede_cargar) return;
    setSelection(current => current.includes(order.id_pedido)
      ? current.filter(id => id !== order.id_pedido)
      : current.length >= MAX_SELECTION ? current : [...current, order.id_pedido]);
  }

  const selectableIds = selectable.map(order => order.id_pedido);
  const withVisible = [...new Set([...selection, ...selectableIds])];
  const rowState = { transferTag: (order: Order) => etiquetaDe(order, transfers, plans), selection, saving, full: selection.length >= MAX_SELECTION, onToggle: toggle, places, onPlace: (order: Order) => setPlaceOf(order.id_pedido) };
  const stops = places ? contarLugares(selection, places) : 0;
  const placeOrder = orders.find(order => order.id_pedido === placeOf);
  const place = placeOf === null ? undefined : places?.get(placeOf);

  async function assign(nextVehicle: number | null) {
    if (!selection.length || selectedOrders.length !== selection.length || saving || !sameSource) return;
    const count = selection.length === 1 ? '1 pedido' : `${selection.length} pedidos`;
    if (nextVehicle === null && !(await askConfirmation({ danger: true, title: '¿Retirar la carga?', confirmLabel: 'Sí, retirar',
      text: `${count} ${selection.length === 1 ? 'dejará' : 'dejarán'} de estar en el camión ${previousPlate ?? ''}.` }))) return;
    if (nextVehicle !== null && previous !== null && !(await askConfirmation({ title: '¿Mover la carga?', confirmLabel: 'Sí, mover',
      text: `${count} (${totalKg(selectedOrders)}) ${selection.length === 1 ? 'pasará' : 'pasarán'} del camión ${previousPlate ?? ''} al ${selectedTruck?.placa ?? ''}.` }))) return;
    setSaving(true);
    setError('');
    try {
      await dispatchRequest('/load', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: selection, vehicle: nextVehicle, previousVehicle: previous, date }),
        signal: AbortSignal.timeout(SAVE_TIMEOUT_MS) });
      setSelection([]);
      // Al mover se elige destino cada vez; al cargar se conserva para seguir llenando el mismo camión
      if (view === 'assigned') setTruck('');
      notifySuccess(nextVehicle === null ? 'Carga retirada' : previous !== null ? 'Carga movida' : 'Carga confirmada',
        nextVehicle === null ? `${count} sin camión.` : `${count} en ${selectedTruck?.placa ?? 'el camión'}.`);
      if (nextVehicle !== null && previous === null && schedule?.truckOrdersReady) void offerOrder(nextVehicle, selectedTruck?.placa ?? 'el camión');
    } catch (failure) {
      if (failure instanceof SinRespuesta) {
        interrupted.current = { orders: selection, vehicle: nextVehicle, count };
        notify({ tone: 'warning', title: 'Se cortó la conexión al guardar', text: `${still(selection.length)}. Al volver revisamos si la carga se guardó.` });
        return;
      }
      setError((failure as Error).message);
      notifyError('No se guardó la carga', (failure as Error).message);
    } finally {
      setSaving(false);
      setGeneration(value => value + 1);
    }
  }

  /** El camión puede seguir recibiendo pedidos, pero nadie los reparte hasta que tenga su orden. */
  async function offerOrder(vehicle: number, plate: string) {
    if (await askConfirmation({ title: `Falta la orden de despacho de ${plate}`, confirmLabel: 'Crear orden', cancelLabel: 'Seguir cargando',
      text: 'Con ella se define el conductor y el auxiliar. Hasta entonces, el chofer no recibe estos pedidos en la app.' })) setOrderTruck(vehicle);
  }

  const tabs: Array<[View, string, number | undefined]> = [
    ['pending', 'Por asignar', board && pendingOrders.length],
    ['assigned', 'Asignados', board && orders.length - pendingOrders.length],
    ['cancelled', 'Anulados', board?.cancelled.length],
  ];

  const actionBar = <footer className={'dispatch-actionbar' + (selection.length ? ' has-selection' : '') + (view === 'assigned' ? ' dispatch-actionbar--move' : '')}>
    <div className="dispatch-actionbar__info">
      <strong>{selection.length === 1 ? '1 pedido seleccionado' : selection.length + ' pedidos seleccionados'}{stops > 0 && (stops === 1 ? ' · 1 lugar' : ` · ${stops} lugares`)}</strong>
      <span>{totalKg(selectedOrders)}{faltanPesar(selectedOrders)}{previousPlate && sameSource ? ' · hoy en ' + previousPlate : ''}
        {/* Al filtrar no se desmarca nada: aquí se ve todo lo marcado, esté o no en la lista */}
        {view === 'pending' && selection.length > 0 && <> · <button type="button" className="dispatch-link" onClick={() => setOnlySelected(!showSelected)}>
          {showSelected ? 'Volver a la lista' : selection.length === 1 ? 'Ver pedido' : 'Ver pedidos'}</button></>}</span>
      {!sameSource && <span className="dispatch-actionbar__warn">Seleccione pedidos del mismo camión.</span>}
      {selection.length >= MAX_SELECTION && <span className="dispatch-actionbar__warn">Máximo {MAX_SELECTION} pedidos por carga.</span>}
    </div>
    <div className="dispatch-truck">
      {view === 'assigned' && <span className="dispatch-truck__label">Vehículo de destino</span>}
      <TruckPicker vehicles={activeVehicles.filter(vehicle => vehicle.id_vehiculo !== previous)} value={selectedTruck} disabled={saving} closed={closed}
        placeholder={view === 'assigned' ? 'Mover a otro camión' : 'Elegir camión'} onChange={vehicle => setTruck(vehicle ? String(vehicle.id_vehiculo) : '')} />
    </div>
    <div className="dispatch-actionbar__controls">
      <button type="button" className="dispatch-btn dispatch-btn--primary"
        disabled={!selection.length || !sameSource || !selectedTruck || saving}
        onClick={() => selectedTruck && void assign(selectedTruck.id_vehiculo)}>
        {view === 'assigned' && <i className="pi pi-arrow-right-arrow-left" aria-hidden="true" />}
        {saving ? 'Guardando…' : (view === 'assigned' ? 'Mover pedidos' : 'Confirmar carga') + (selection.length ? ' (' + selection.length + ')' : '')}
      </button>
      {view === 'assigned' && <button type="button" className="dispatch-btn" disabled={!selection.length || !sameSource || previous === null || saving}
        onClick={() => void assign(null)}>Retirar carga</button>}
      <button type="button" className="dispatch-btn dispatch-btn--link" disabled={!selection.length || saving}
        onClick={() => setSelection([])}>Limpiar</button>
    </div>
  </footer>;

  return <section className="dispatch">
    <header className="dispatch-head">
      <div>
        <p className="dispatch-eyebrow">Distribución / Pedidos</p>
        <h1>Asignación de pedidos</h1>
        <p className="dispatch-updated" role="status">
          {updatedAt ? 'Actualización automática cada 15 s' : 'Cargando despacho…'}
        </p>
      </div>
      <div className="dispatch-head__actions">
      {layout?.toggleMap && <button type="button" className="dispatch-btn dispatch-mapbtn" aria-pressed={!!layout.mapVisible}
        onClick={layout.toggleMap}>
        <i className={layout.mapVisible ? 'pi pi-times' : 'pi pi-map'} aria-hidden="true" />
        {layout.mapVisible ? 'Ocultar mapa' : 'Ver mapa'}
      </button>}
      <DateFilter date={date} onChange={changeDate} calendar max={ultimoDia()} />
      </div>
    </header>

    <WeekCalendar date={date} disabled={saving} onChange={changeDate} />

    <nav className="dispatch-tabs" role="tablist" aria-label="Vista de despacho">
      {tabs.map(([id, label, count]) => <button key={id} type="button" role="tab" aria-selected={view === id}
        className={(view === id ? 'is-active' : '') + (id === 'cancelled' ? ' is-apart' : '')}
        onClick={() => openView(id)}>
        {label}{count !== undefined && <span className="dispatch-count">{count}</span>}
      </button>)}
    </nav>

    {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}

    {board && view === 'pending' && <>
      <div className="dispatch-filters">
        <label className="dispatch-search"><span className="dispatch-sr">Buscar</span>
          <input type="search" value={search} disabled={saving} placeholder="Buscar pedido, cliente, producto o lugar…"
            onChange={event => { setSearch(event.target.value); setOnlySelected(false); }} /></label>
        <label className="dispatch-filter"><span className="dispatch-sr">Cartera</span><select value={portfolio} disabled={saving}
          onChange={event => { setPortfolio(event.target.value); setOnlySelected(false); }}>
          <option value="">Carteras</option>
          {portfolios.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select></label>
        {(toTransfer > 0 || onlyTransfer) && <button type="button" className="dispatch-btn dispatch-filter__transfer" aria-pressed={onlyTransfer} disabled={saving}
          onClick={() => { setOnlyTransfer(!onlyTransfer); setOnlySelected(false); }}>Trasbordo ({toTransfer})</button>}
      </div>

      <p className="dispatch-summary" role="status">
        <strong>{visible.length}</strong> {visible.length === 1 ? 'pedido' : 'pedidos'} · <strong>{totalKg(visible)}</strong>
        {loaded.length > 0 && <> · {loaded.length === 1 ? '1 ya tiene camión' : loaded.length + ' ya tienen camión'}: <strong>
          {loadedPlates.slice(0, 3).join(', ')}{loadedPlates.length > 3 ? '…' : ''}</strong>{' '}
          <button type="button" className="dispatch-link" onClick={() => openView('assigned')}>Ver en Asignados</button></>}
        {visible.some(porPesar) && <span className="dispatch-tag dispatch-tag--pending dispatch-summary__weigh">{visible.filter(porPesar).length} por pesar</span>}
      </p>

      {!board.unweighedReady && pendingOrders.some(porPesar) && <p className="dispatch-message" role="status">
        Los pedidos «Por pesar» todavía no se pueden marcar: falta activarlo en la base de datos.</p>}
      <div className="dispatch-list" role="table" aria-label="Pedidos por asignar">
        <div className="dispatch-row dispatch-row--head" role="row">
          <span role="columnheader"><input type="checkbox" aria-label="Seleccionar pedidos visibles"
            checked={allVisibleSelected}
            disabled={!selectable.length || withVisible.length > MAX_SELECTION || saving}
            title={withVisible.length > MAX_SELECTION ? 'Máximo 100 pedidos por carga: filtre para marcar menos' : undefined}
            onChange={() => setSelection(allVisibleSelected ? selection.filter(id => !selectableIds.includes(id)) : withVisible)} /></span>
          <span role="columnheader">Pedido</span>
          <span role="columnheader">Cliente y producto</span>
          <span role="columnheader">Ruta / Cartera</span>
          <span role="columnheader" className="dispatch-num">Peso neto</span>
        </div>
        {visible.map(order => <OrderRow key={order.id_pedido} order={order} {...rowState} />)}
        {!visible.length && <p className="dispatch-empty">{pendingOrders.length ? 'No hay pedidos para los filtros seleccionados.' : orders.length ? 'Todos los pedidos ya tienen camión.' : 'Todavía no hay pedidos en esta fecha.'}</p>}
      </div>

      {actionBar}
    </>}

    {board && view === 'assigned' && <AssignedTrucks date={date} closed={closed} missing={missing} onOrder={setOrderTruck} loading={!updatedAt} onDate={changeDate} vehicles={board.vehicles} orders={orders}
      max={MAX_SELECTION} error={error} actions={actionBar} onSelectMany={setSelection} {...rowState} />}

    {board && view === 'cancelled' && <div className="dispatch-cancelled">
      {board.cancelled.map(item => <article key={item.id_pedido_erp} className="dispatch-cancel">
        <div className="dispatch-cancel__main">
          <strong>{item.numero || item.id_pedido_erp}</strong>
          <span className="dispatch-tag dispatch-tag--danger">{item.notificacion}</span>
        </div>
        <div className="dispatch-cancel__meta">
          <span>Camión anterior: {item.placa_anterior ? <strong>{item.placa_anterior}</strong> : 'no estaba asignado'}</span>
          {item.fecha_deteccion_utc && <span>Detectado {formatDateTime.format(new Date(item.fecha_deteccion_utc))}</span>}
        </div>
      </article>)}
      {!board.cancelled.length && <p className="dispatch-empty">No hay pedidos anulados para la fecha.</p>}
    </div>}

    {orderTruck !== null && schedule && updatedAt && <DepartureDialog key={orderTruck} date={date} vehicleId={orderTruck}
      departureId={schedule.departures.filter(item => item.vehicleId === orderTruck && !schedule.truckOrders.some(({ departureId }) => departureId === item.id))
        .sort((a, b) => a.time.localeCompare(b.time))[0]?.id ?? null}
      departures={schedule.departures} vehicles={board?.vehicles ?? []} ordersOf={id => orders.filter(order => order.id_vehiculo === id)}
      truckOrders={schedule.truckOrders} truckOrdersReady={schedule.truckOrdersReady} ready={schedule.ready} returnReady={schedule.returnReady} tripsReady={schedule.tripsReady}
      onSaved={reloadSchedule} onClose={() => setOrderTruck(null)} />}
    {placeOrder && place && <PlaceDialog key={placeOrder.id_pedido} order={placeOrder} place={place} sameLocal={mismoLocal(place, places!)} ready={canChoosePlace}
      onSaved={reloadPlaces} onClose={() => setPlaceOf(null)} />}
  </section>;
}
