import { useState } from 'react';
import type { Schedule } from '../tipos/schedule.types';
import type { Transfer } from '../tipos/trasbordo.types';
import { buscarPersonas } from '../utilidades/buscar-personas';
import { cumplimiento, porViaje, retorno } from '../utilidades/cumplimiento';
import { ESTADOS, horaEntrega, RESULTADOS, type Parada, type Reparto } from '../utilidades/entregas';
import { kg, productsOf, routeLabel } from '../utilidades/order-labels';
import { historialDe, horaTrasbordo } from '../utilidades/trasbordos';
import { DeliveryDetail } from './DeliveryDetail';
import { FloatingWindow } from './FloatingWindow';
import './transfers.scss';

export const nameOf = ({ order, delivery }: Parada) => order?.cliente_nombre?.trim() || delivery?.customer.trim() || 'Cliente sin nombre';
export const numberOf = ({ order, delivery }: Parada) => (order?.numero ?? delivery?.order ?? '').trim();

/** Cómo salió de este camión un pedido que no entregó él mismo. */
export const closedBy = ({ transfer, passed }: Parada) => !transfer ? null : passed ? 'Pasó a ' + transfer.to?.plate : transfer.type === 'AGENCIA' ? 'Entregado a agencia' : 'Entregado por trasbordo';

/** Pedidos de un camión, con quién salió y cómo se cerró cada uno. */
export function TruckDeliveriesDialog({ truck, date, schedule, transfers, onChanged, onClose }: {
  truck: Reparto; date: string; schedule: Schedule | null; transfers: Transfer[]; onChanged: () => void; onClose: () => void;
}) {
  const [opened, setOpened] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const { plate, status } = truck;
  const stops = [...truck.stops, ...truck.passed];

  const own = (schedule?.departures ?? []).filter(item => item.plate.trim() === plate).sort((a, b) => a.time.localeCompare(b.time));
  const mine = <T extends { vehicleId: number }>(list: T[] = []) => list.filter(item => item.vehicleId === own[0]?.vehicleId);
  const moves = porViaje(date, own.map(({ time }) => time), mine(schedule?.exits), mine(schedule?.entries));
  const visible = stops.filter(stop => buscarPersonas([{ id: 0, name: [numberOf(stop), nameOf(stop), ...(stop.order ? productsOf(stop.order) : [])].join(' ') }], search).length > 0);
  const stop = stops.find(({ key }) => key === opened);

  return <>
    <FloatingWindow title={plate} subtitle={'Entregas · ' + date.split('-').reverse().join('/')} icon="pi pi-truck" onClose={onClose}
      tag={<span className={'dispatch-tag dispatch-tag--' + ESTADOS[status].tone}>{ESTADOS[status].label}</span>}>
      <div className="delivery-body">
        {own.length ? own.map((departure, index) => {
          const { exit } = cumplimiento(date, departure.time, moves[index].exits);
          const { entry } = retorno(date, departure.time, departure.returnTime, moves[index].exits, moves[index].entries);
          return <dl key={departure.id} className="delivery-crew">
            {own.length > 1 && <div className="is-wide"><dd>Viaje {index + 1}</dd></div>}
            <div><dt>Chofer</dt><dd>{departure.driver.name}</dd></div>
            <div><dt>Auxiliar</dt><dd>{departure.assistant?.name ?? 'Sin auxiliar'}</dd></div>
            <div><dt>{exit ? 'Salida real' : 'Salida prevista'}</dt><dd>{exit ?? departure.time}</dd></div>
            <div><dt>{entry ? 'Retorno real' : 'Retorno previsto'}</dt><dd>{entry ?? departure.returnTime ?? 'Sin horario'}</dd></div>
          </dl>;
        }) : <p className="delivery-crew is-empty">Este camión no tiene la salida programada en Despacho.</p>}
        <input type="search" className="dispatch-day__search" aria-label="Buscar pedido, cliente o producto" placeholder="Buscar pedido, cliente o producto…"
          value={search} onChange={event => setSearch(event.target.value)} />
        {visible.length > 0 ? <table className="dispatch-order__table delivery-orders">
          <thead><tr><th scope="col">Pedido</th><th scope="col">Cliente y producto</th><th scope="col">Entrega</th><th scope="col">Estado</th>
            <th scope="col"><span className="dispatch-sr">Detalle</span></th></tr></thead>
          <tbody>{visible.map(item => {
            const { key, order, delivery } = item;
            const result = !item.passed && delivery ? RESULTADOS[delivery.result] : undefined;
            const cameFrom = item.passed || !order ? undefined : historialDe(transfers, order.id_pedido).filter(({ to }) => to?.plate.trim() === plate).at(-1);
            return <tr key={key} onClick={() => setOpened(key)}>
              <td className="delivery-orders__number">{numberOf(item)}</td>
              <td className="delivery-orders__client"><strong>{nameOf(item)}</strong>
                {order ? <>{productsOf(order).map((product, index) => <span key={index}>{product}</span>)}<small>{routeLabel(order)} · {kg(order.peso_neto)}</small>{cameFrom && <small>Vino de {cameFrom.from.plate}, {horaTrasbordo(cameFrom.at)}</small>}</>
                  : <small>Pedido de otro día</small>}</td>
              <td className="delivery-orders__time">{result ? horaEntrega(delivery!) : item.transfer ? horaTrasbordo(item.transfer.at) : '—'}</td>
              <td className="delivery-orders__status"><span className={'dispatch-tag dispatch-tag--' + (result?.tone ?? (item.passed ? 'transfer' : item.transfer ? 'loaded' : 'muted'))}>{result?.label ?? closedBy(item) ?? 'Pendiente'}</span></td>
              <td className="delivery-orders__eye"><button type="button" className="dispatch-day__icon" aria-haspopup="dialog" aria-label={'Ver detalle del pedido ' + numberOf(item)} title="Ver detalle">
                <i className="pi pi-eye" aria-hidden="true" /></button></td>
            </tr>;
          })}</tbody>
        </table> : <p className="dispatch-empty">Ningún pedido coincide con la búsqueda.</p>}
      </div>
    </FloatingWindow>
    {stop && <DeliveryDetail key={stop.key} stop={stop} plate={plate} transfers={transfers} onChanged={onChanged} onClose={() => setOpened(null)} />}
  </>;
}
