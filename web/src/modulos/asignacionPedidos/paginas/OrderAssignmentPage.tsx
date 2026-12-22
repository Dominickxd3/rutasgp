import { useEffect, useMemo, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { useOutletContext } from 'react-router-dom';
import { askConfirmation, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { apiFetch } from '../../../compartido/api/api-fetch';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import './dispatch.scss';

type Order = {
  id_pedido: number; numero: string; id_cliente: number; peso_neto: number;
  supervisor: string | null; grupo_cliente: string | null; ruta_cliente: string | null;
  cliente_nombre?: string | null; supervisor_nombre?: string | null; grupo_nombre?: string | null;
  ruta_nombre?: string | null; productos?: string | null;
  ruta_entrega: string | null; id_vehiculo: number | null; placa: string | null; puede_cargar: boolean;
};
type Vehicle = { id_vehiculo: number; placa: string; activo: boolean; pedidos_a_bordo: number };
type Cancelled = {
  id_pedido_erp: number; numero: string; placa_anterior: string | null; notificacion: string;
  fecha_deteccion_utc?: string | null;
};
type Board = { orders: Order[]; vehicles: Vehicle[]; cancelled: Cancelled[] };
type View = 'orders' | 'vehicles' | 'cancelled';

type LayoutContext = { mapVisible?: boolean; toggleMap?: () => void } | undefined;

const MAX_SELECTION = 100;
const formatWeight = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });
const formatTime = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const formatDateTime = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());
const routeOf = (order: Order) => order.ruta_entrega?.startsWith('094')
  ? order.ruta_entrega.slice(3).trim() : order.ruta_cliente?.trim();
const kg = (value: number | null | undefined) => value == null ? '—' : formatWeight.format(value) + ' kg';
const sumKg = (list: Order[]) => list.reduce((total, order) => total + (order.peso_neto ?? 0), 0);
const clientOf = (order: Order) => order.cliente_nombre?.trim() || 'Cliente sin nombre';
const productsOf = (order: Order) => order.productos?.trim() || 'Producto sin descripción';
const routeLabel = (order: Order) => order.ruta_nombre?.trim() || (routeOf(order) ? 'Ruta ' + routeOf(order) : 'Sin ruta');

async function dispatchRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(API_BASE_URL + '/orders/dispatch' + path, {
    ...init,
    cache: 'no-store',
    headers: { Accept: 'application/json', ...init?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof body?.message === 'string' ? body.message : 'No se pudo consultar despacho.');
  }
  return response.json() as Promise<T>;
}

/** Placa del camión, o aviso de que el pedido aún no tiene camión. */
function TruckTag({ plate }: { plate: string | null }) {
  return plate
    ? <span className="dispatch-tag dispatch-tag--truck"><i className="pi pi-truck" aria-hidden="true" />{plate}</span>
    : <span className="dispatch-tag dispatch-tag--pending">Sin camión</span>;
}

export function OrderAssignmentPage() {
  const layout = useOutletContext<LayoutContext>();
  const [date, setDate] = useState(today);
  const [board, setBoard] = useState<Board>();
  const [filters, setFilters] = useState({ supervisor: '', group: '', route: '' });
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<number[]>([]);
  const [truck, setTruck] = useState('');
  const [view, setView] = useState<View>('orders');
  const [generation, setGeneration] = useState(0);
  useCambios(['pedidos'], () => setGeneration((current) => current + 1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [openVehicles, setOpenVehicles] = useState<number[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = Object.values(filters).filter(Boolean).length;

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
          setSelection(current => current.filter(id => result.orders.some(order => order.id_pedido === id && order.puede_cargar)));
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

  const orders = board?.orders ?? [];
  const filterOptions = useMemo(() => {
    const options = (getCode: (order: Order) => string | null | undefined, getName: (order: Order) => string | null | undefined) => {
      const labels = new Map<string, string>();
      for (const order of board?.orders ?? []) {
        const code = getCode(order)?.trim();
        const name = getName(order)?.trim();
        if (code && (name || !labels.has(code))) labels.set(code, name || 'Código ' + code);
      }
      return [...labels].sort((a, b) => a[1].localeCompare(b[1], 'es'));
    };
    return {
      supervisor: options(order => order.supervisor, order => order.supervisor_nombre),
      group: options(order => order.grupo_cliente, order => order.grupo_nombre),
      route: options(routeOf, order => order.ruta_nombre),
    };
  }, [board]);
  const term = search.trim().toLocaleLowerCase('es');
  const visible = orders.filter(order =>
    (!filters.supervisor || order.supervisor?.trim() === filters.supervisor) &&
    (!filters.group || order.grupo_cliente?.trim() === filters.group) &&
    (!filters.route || routeOf(order) === filters.route) &&
    (!term || [order.numero, order.cliente_nombre, order.productos, order.placa]
      .some(value => value?.toLocaleLowerCase('es').includes(term))));
  const selectedOrders = orders.filter(order => selection.includes(order.id_pedido));
  const previous = selectedOrders[0]?.id_vehiculo ?? null;
  const sameSource = selectedOrders.every(order => order.id_vehiculo === previous);
  const selectable = visible.filter(order => order.puede_cargar);
  const activeVehicles = board?.vehicles.filter(vehicle => vehicle.activo) ?? [];
  const selectedTruck = activeVehicles.find(vehicle => String(vehicle.id_vehiculo) === truck);
  const withoutTruck = visible.filter(order => order.id_vehiculo === null).length;
  const allVisibleSelected = selectable.length > 0 && selectable.every(order => selection.includes(order.id_pedido));
  const previousPlate = selectedOrders[0]?.placa ?? null;

  function toggle(order: Order) {
    if (saving || !order.puede_cargar) return;
    setSelection(current => current.includes(order.id_pedido)
      ? current.filter(id => id !== order.id_pedido)
      : current.length >= MAX_SELECTION ? current : [...current, order.id_pedido]);
  }

  async function assign(nextVehicle: number | null) {
    if (!selection.length || selectedOrders.length !== selection.length || saving || !sameSource) return;
    const count = selection.length === 1 ? '1 pedido' : `${selection.length} pedidos`;
    if (nextVehicle === null && !(await askConfirmation({ danger: true, title: '¿Retirar la carga?', confirmLabel: 'Sí, retirar',
      text: `${count} ${selection.length === 1 ? 'dejará' : 'dejarán'} de estar en el camión ${previousPlate ?? ''}.` }))) return;
    setSaving(true);
    setError('');
    try {
      await dispatchRequest('/load', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: selection, vehicle: nextVehicle, previousVehicle: previous }) });
      setSelection([]);
      notifySuccess(nextVehicle === null ? 'Carga retirada' : 'Carga confirmada',
        nextVehicle === null ? `${count} sin camión.` : `${count} en ${selectedTruck?.placa ?? 'el camión'}.`);
    } catch (failure) {
      setError((failure as Error).message);
      notifyError('No se guardó la carga', (failure as Error).message);
    } finally {
      setSaving(false);
      setGeneration(value => value + 1);
    }
  }

  const tabs: Array<[View, string, string, number | undefined]> = [
    ['orders', 'Listos para despacho', 'Listos', board?.orders.length],
    ['vehicles', 'Por camión', 'Por camión', board?.vehicles.filter(vehicle => vehicle.pedidos_a_bordo > 0).length],
    ['cancelled', 'Pedidos anulados', 'Anulados', board?.cancelled.length],
  ];

  return <section className="dispatch">
    <header className="dispatch-head">
      <div>
        <p className="dispatch-eyebrow">Distribución</p>
        <h1>Asignación de pedidos</h1>
        <p className="dispatch-updated" role="status">
          {updatedAt ? 'Actualizado ' + formatTime.format(updatedAt) + ' · se actualiza cada 15 s' : 'Cargando despacho…'}
        </p>
      </div>
      <div className="dispatch-head__actions">
      {layout?.toggleMap && <button type="button" className="dispatch-btn dispatch-mapbtn" aria-pressed={!!layout.mapVisible}
        onClick={layout.toggleMap}>
        <i className={layout.mapVisible ? 'pi pi-times' : 'pi pi-map'} aria-hidden="true" />
        {layout.mapVisible ? 'Ocultar mapa' : 'Ver mapa'}
      </button>}
      <label className="dispatch-date">Fecha<input type="date" value={date} disabled={saving} onChange={event => {
        setDate(event.target.value); setBoard(undefined); setSelection([]); setUpdatedAt(null);
      }} /></label>
      </div>
    </header>

    <nav className="dispatch-tabs" role="tablist" aria-label="Vista de despacho">
      {tabs.map(([id, label, short, count]) => <button key={id} type="button" role="tab" aria-selected={view === id} title={label}
        className={view === id ? 'is-active' : ''} onClick={() => setView(id)}>
        <span className="dispatch-tab__long">{label}</span><span className="dispatch-tab__short" aria-hidden="true">{short}</span>
        {count !== undefined && <span className="dispatch-count">{count}</span>}
      </button>)}
    </nav>

    {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}

    {board && view === 'orders' && <>
      <div className={'dispatch-filters' + (filtersOpen ? ' is-open' : '')}>
        <label className="dispatch-search">Buscar
          <input type="search" value={search} disabled={saving} placeholder="Pedido, cliente, producto o placa"
            onChange={event => { setSearch(event.target.value); setSelection([]); }} /></label>
        {/* En pantallas angostas los filtros se pliegan detrás de este botón */}
        <button type="button" className="dispatch-btn dispatch-filters__toggle" aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(open => !open)}>
          <i className="pi pi-filter" aria-hidden="true" /> Filtros{activeFilters ? ' (' + activeFilters + ')' : ''}
        </button>
        {([['supervisor', 'Supervisor'], ['group', 'Grupo de clientes'], ['route', 'Ruta']] as const).map(([field, label]) =>
          <label key={field} className="dispatch-filter">{label}<select value={filters[field]} disabled={saving} onChange={event => {
            setFilters({ ...filters, [field]: event.target.value }); setSelection([]);
          }}><option value="">Todos</option>{filterOptions[field].map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>)}
      </div>

      <p className="dispatch-summary">
        <strong>{visible.length}</strong> pedidos · <strong>{kg(sumKg(visible))}</strong>
        {withoutTruck > 0 && <> · <span className="dispatch-summary__pending">{withoutTruck} sin camión</span></>}
      </p>

      <div className="dispatch-list" role="table" aria-label="Pedidos listos para despacho">
        <div className="dispatch-row dispatch-row--head" role="row">
          <span role="columnheader"><input type="checkbox" aria-label="Seleccionar pedidos visibles"
            checked={allVisibleSelected}
            disabled={!selectable.length || selectable.length > MAX_SELECTION || saving}
            title={selectable.length > MAX_SELECTION ? 'Filtre hasta 100 pedidos para seleccionarlos juntos' : undefined}
            onChange={() => setSelection(allVisibleSelected ? [] : selectable.map(order => order.id_pedido))} /></span>
          <span role="columnheader">Pedido</span>
          <span role="columnheader">Cliente y producto</span>
          <span role="columnheader" className="dispatch-num">Peso neto</span>
          <span role="columnheader">Ruta · grupo · supervisor</span>
          <span role="columnheader">Camión</span>
        </div>
        {visible.map(order => {
          const checked = selection.includes(order.id_pedido);
          const blocked = saving || !order.puede_cargar || (selection.length >= MAX_SELECTION && !checked);
          return <div key={order.id_pedido} role="row"
            className={'dispatch-row' + (checked ? ' is-selected' : '') + (!order.puede_cargar ? ' is-locked' : '')}
            onClick={event => { if (!(event.target as HTMLElement).closest('input')) toggle(order); }}>
            <span role="cell" className="dispatch-cell-check"><input type="checkbox"
              aria-label={'Seleccionar pedido ' + (order.numero || order.id_pedido)}
              checked={checked} disabled={blocked}
              onChange={event => setSelection(current => event.target.checked
                ? [...current, order.id_pedido] : current.filter(id => id !== order.id_pedido))} /></span>
            <span role="cell" className="dispatch-cell-order"><strong>{order.numero || order.id_pedido}</strong></span>
            <span role="cell" className="dispatch-cell-client">
              <strong title={clientOf(order)}>{clientOf(order)}</strong>
              <small title={productsOf(order)}>{productsOf(order)}</small>
            </span>
            <span role="cell" className="dispatch-num dispatch-cell-weight"><strong>{kg(order.peso_neto)}</strong></span>
            <span role="cell" className="dispatch-cell-route">
              <span title={routeLabel(order)}>{routeLabel(order)}</span>
              <small title={(order.grupo_nombre?.trim() || 'Sin grupo') + ' · ' + (order.supervisor_nombre?.trim() || 'Sin supervisor')}>
                {order.grupo_nombre?.trim() || 'Sin grupo'} · {order.supervisor_nombre?.trim() || 'Sin supervisor'}
              </small>
            </span>
            <span role="cell" className="dispatch-cell-truck"><TruckTag plate={order.placa} /></span>
          </div>;
        })}
        {!visible.length && <p className="dispatch-empty">No hay pedidos para los filtros seleccionados.</p>}
      </div>

      <footer className={'dispatch-actionbar' + (selection.length ? ' has-selection' : '')}>
        <div className="dispatch-actionbar__info">
          <strong>{selection.length === 0 ? 'Ningún pedido seleccionado'
            : selection.length === 1 ? '1 pedido seleccionado' : selection.length + ' pedidos seleccionados'}</strong>
          <span>{selection.length ? kg(sumKg(selectedOrders)) + (previousPlate ? ' · hoy en ' + previousPlate : ' · sin camión') : 'Marque pedidos para cargarlos'}</span>
          {!sameSource && <span className="dispatch-actionbar__warn">Seleccione pedidos sin camión o del mismo camión.</span>}
          {selection.length >= MAX_SELECTION && <span className="dispatch-actionbar__warn">Máximo {MAX_SELECTION} pedidos por carga.</span>}
        </div>
        <div className="dispatch-actionbar__controls">
          <label className="dispatch-truck"><span>Camión</span><select aria-label="Camión" value={truck} onChange={event => setTruck(event.target.value)} disabled={saving}>
            <option value="">Elegir camión</option>
            {activeVehicles.map(vehicle =>
              <option key={vehicle.id_vehiculo} value={vehicle.id_vehiculo}>{vehicle.placa} · {vehicle.pedidos_a_bordo} a bordo</option>)}
          </select></label>
          <button type="button" className="dispatch-btn dispatch-btn--primary"
            disabled={!selection.length || !sameSource || !selectedTruck || saving}
            onClick={() => selectedTruck && void assign(selectedTruck.id_vehiculo)}>
            {saving ? 'Guardando…' : 'Confirmar carga' + (selection.length ? ' (' + selection.length + ')' : '')}
          </button>
          <button type="button" className="dispatch-btn" disabled={!selection.length || !sameSource || previous === null || saving}
            onClick={() => void assign(null)}>Retirar carga</button>
          <button type="button" className="dispatch-btn dispatch-btn--link" disabled={!selection.length || saving}
            onClick={() => setSelection([])}>Limpiar</button>
        </div>
      </footer>
    </>}

    {board && view === 'vehicles' && <div className="dispatch-vehicles">
      {/* Primero los camiones con carga; los vacíos quedan al final */}
      {[...board.vehicles].sort((a, b) => b.pedidos_a_bordo - a.pedidos_a_bordo).map(vehicle => {
        const aboard = orders.filter(order => order.id_vehiculo === vehicle.id_vehiculo);
        const open = openVehicles.includes(vehicle.id_vehiculo);
        return <article key={vehicle.id_vehiculo} className={'dispatch-vehicle' + (open ? ' is-open' : '')}>
          <button type="button" className="dispatch-vehicle__head" aria-expanded={open} disabled={!aboard.length}
            onClick={() => setOpenVehicles(current => open ? current.filter(id => id !== vehicle.id_vehiculo) : [...current, vehicle.id_vehiculo])}>
            <span className="dispatch-vehicle__plate"><i className="pi pi-truck" aria-hidden="true" />{vehicle.placa}
              {!vehicle.activo && <span className="dispatch-tag dispatch-tag--muted">Inactivo</span>}</span>
            <span className="dispatch-vehicle__count"><strong>{vehicle.pedidos_a_bordo}</strong> a bordo</span>
            <span className="dispatch-vehicle__kg">{aboard.length ? kg(sumKg(aboard)) : ''}</span>
            <i className={'pi ' + (open ? 'pi-chevron-up' : 'pi-chevron-down')} aria-hidden="true" />
          </button>
          {open && <ul className="dispatch-vehicle__orders">
            {aboard.map(order => <li key={order.id_pedido}>
              <strong>{order.numero || order.id_pedido}</strong>
              <span title={clientOf(order)}>{clientOf(order)}</span>
              <span className="dispatch-num">{kg(order.peso_neto)}</span>
            </li>)}
            {vehicle.pedidos_a_bordo > aboard.length && <li className="dispatch-vehicle__note">
              {vehicle.pedidos_a_bordo - aboard.length} pedido(s) a bordo no pertenecen a la fecha consultada.
            </li>}
          </ul>}
        </article>;
      })}
      {!board.vehicles.length && <p className="dispatch-empty">No hay camiones activos ni con carga.</p>}
    </div>}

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
  </section>;
}
