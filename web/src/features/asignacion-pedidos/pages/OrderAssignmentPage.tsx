import { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../../flota/services/fleet.service';
import './dispatch.scss';

type Order = {
  id_pedido: number; numero: string; id_cliente: number; peso_neto: number;
  supervisor: string | null; grupo_cliente: string | null; ruta_cliente: string | null;
  cliente_nombre?: string | null; supervisor_nombre?: string | null; grupo_nombre?: string | null;
  ruta_nombre?: string | null; productos?: string | null;
  ruta_entrega: string | null; id_vehiculo: number | null; placa: string | null; puede_cargar: boolean;
};
type Vehicle = { id_vehiculo: number; placa: string; activo: boolean; pedidos_a_bordo: number };
type Cancelled = { id_pedido_erp: number; numero: string; placa_anterior: string | null; notificacion: string };
type Board = { orders: Order[]; vehicles: Vehicle[]; cancelled: Cancelled[] };

const key = import.meta.env.VITE_API_KEY?.trim();
const formatWeight = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());
const routeOf = (order: Order) => order.ruta_entrega?.startsWith('094')
  ? order.ruta_entrega.slice(3).trim() : order.ruta_cliente?.trim();

async function dispatchRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(API_BASE_URL + '/orders/dispatch' + path, {
    ...init,
    cache: 'no-store',
    headers: { Accept: 'application/json',
      ...(key ? { 'x-api-key': key } : {}), ...init?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof body?.message === 'string' ? body.message : 'No se pudo consultar despacho.');
  }
  return response.json() as Promise<T>;
}

export function OrderAssignmentPage() {
  const [date, setDate] = useState(today);
  const [board, setBoard] = useState<Board>();
  const [filters, setFilters] = useState({ supervisor: '', group: '', route: '' });
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<number[]>([]);
  const [truck, setTruck] = useState('');
  const [view, setView] = useState('orders');
  const [generation, setGeneration] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const result = await dispatchRequest<Board>( '?date=' + encodeURIComponent(date), { signal: controller.signal });
        if (!controller.signal.aborted) {
          setBoard(result);
          setSelection(current => current.filter(id => result.orders.some(order => order.id_pedido === id && order.puede_cargar)));
          setError('');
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
  const selectedTruck = board?.vehicles.find(vehicle => String(vehicle.id_vehiculo) === truck && vehicle.activo);

  async function assign(nextVehicle: number | null) {
    if (!selection.length || selectedOrders.length !== selection.length || saving || !sameSource) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await dispatchRequest('/load', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: selection, vehicle: nextVehicle, previousVehicle: previous }) });
      setSelection([]);
      setNotice(nextVehicle === null ? 'Carga retirada.' : 'Carga confirmada.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
      setGeneration(value => value + 1);
    }
  }

  return <section className="dispatch">
    <header><h1>Asignación de pedidos</h1></header>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <>
      <div className="dispatch-controls">
        <label>Fecha<input type="date" value={date} disabled={saving} onChange={event => {
          setDate(event.target.value); setBoard(undefined); setSelection([]); setNotice('');
        }} /></label>
        <label>Vista<select value={view} onChange={event => setView(event.target.value)}>
          <option value="orders">Pedidos pesados</option><option value="vehicles">Por camión</option><option value="cancelled">Pedidos anulados</option>
        </select></label>
      </div>
      {!board && !error && <p role="status">Cargando despacho…</p>}
      {board && view === 'orders' && <>
        <div className="dispatch-controls">
          <label>Buscar pedido, cliente o producto<input type="search" value={search} disabled={saving}
            onChange={event => { setSearch(event.target.value); setSelection([]); }} /></label>
          {([['supervisor', 'Supervisor'], ['group', 'Grupo de clientes'], ['route', 'Ruta']] as const).map(([field, label]) =>
            <label key={field}>{label}<select value={filters[field]} disabled={saving} onChange={event => {
              setFilters({ ...filters, [field]: event.target.value }); setSelection([]);
            }}><option value="">Todos</option>{filterOptions[field].map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>)}
        </div>
        <div className="dispatch-controls">
          <button type="button" disabled={!selectable.length || selectable.length > 100 || saving}
            onClick={() => setSelection(selectable.map(order => order.id_pedido))}>Seleccionar visibles</button>
          <button type="button" disabled={!selection.length || saving} onClick={() => setSelection([])}>Limpiar selección</button>
          <label>Camión<select value={truck} onChange={event => setTruck(event.target.value)} disabled={saving}>
            <option value="">Seleccionar camión</option>
            {board.vehicles.filter(vehicle => vehicle.activo).map(vehicle =>
              <option key={vehicle.id_vehiculo} value={vehicle.id_vehiculo}>{vehicle.placa}</option>)}
          </select></label>
          <button type="button" disabled={!selection.length || !sameSource || !selectedTruck || saving}
            onClick={() => selectedTruck && void assign(selectedTruck.id_vehiculo)}>Confirmar carga ({selection.length})</button>
          <button type="button" disabled={!selection.length || !sameSource || previous === null || saving}
            onClick={() => void assign(null)}>Retirar carga</button>
        </div>
        {!sameSource && <p>Para mover varios pedidos juntos, seleccione pedidos sin asignar o del mismo camión.</p>}
        <div className="dispatch-table dispatch-orders"><table><thead><tr>
          <th>Selección</th><th>Pedido</th><th>Cliente y producto</th><th>Peso neto</th><th>Grupo y supervisor</th><th>Ruta</th><th>Camión</th>
        </tr></thead><tbody>
          {visible.map(order => <tr key={order.id_pedido}><td><input type="checkbox"
            aria-label={'Seleccionar pedido ' + (order.numero || order.id_pedido)}
            checked={selection.includes(order.id_pedido)}
            disabled={saving || !order.puede_cargar || (selection.length >= 100 && !selection.includes(order.id_pedido))}
            onChange={event => setSelection(current => event.target.checked ? [...current, order.id_pedido] : current.filter(id => id !== order.id_pedido))} /></td>
            <td data-label="Pedido"><strong>{order.numero || order.id_pedido}</strong></td>
            <td data-label="Cliente y producto"><strong>{order.cliente_nombre?.trim() || 'Cliente sin nombre'}</strong>
              <small>{order.productos?.trim() || 'Producto sin descripción'}</small></td>
            <td data-label="Peso neto"><strong>{order.peso_neto == null ? '—' : formatWeight.format(order.peso_neto) + ' kg'}</strong></td>
            <td data-label="Grupo y supervisor">{order.grupo_nombre?.trim() || 'Sin grupo identificado'}
              <small>{order.supervisor_nombre?.trim() || 'Sin supervisor identificado'}</small></td>
            <td data-label="Ruta">{order.ruta_nombre?.trim() || 'Sin ruta identificada'}</td>
            <td data-label="Camión">{order.placa || 'Sin asignar'}</td></tr>)}
        </tbody></table>{!visible.length && <p>No hay pedidos para los filtros seleccionados.</p>}</div>
      </>}
      {board && view === 'vehicles' && <div className="dispatch-table"><table><thead><tr><th>Camión</th><th>Pedidos a bordo</th></tr></thead>
        <tbody>{board.vehicles.map(item => <tr key={item.id_vehiculo}><td>{item.placa}</td><td>{item.pedidos_a_bordo}</td></tr>)}</tbody>
      </table></div>}
      {board && view === 'cancelled' && <div className="dispatch-table"><table><thead><tr>
        <th>Pedido</th><th>Estado</th><th>Camión anterior</th></tr></thead>
        <tbody>{board.cancelled.map(item => <tr key={item.id_pedido_erp}>
          <td>{item.numero || item.id_pedido_erp}</td><td>{item.notificacion}</td><td>{item.placa_anterior || '—'}</td></tr>)}</tbody>
      </table>{!board.cancelled.length && <p>No hay pedidos anulados para la fecha.</p>}</div>}
    </>
  </section>;
}
