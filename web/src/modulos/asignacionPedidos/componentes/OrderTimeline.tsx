import type { Delivery } from '../tipos/delivery.types';
import type { Transfer } from '../tipos/trasbordo.types';
import { horaEntrega, RESULTADOS } from '../utilidades/entregas';
import { estadoTrasbordo, horaTrasbordo, MOTIVOS, receptorDe } from '../utilidades/trasbordos';
import { TransferStatus } from './TransferStatus';

/** El camino de un pedido: con qué camión salió, por cuáles pasó y cómo terminó. */
export function OrderTimeline({ transfers, delivery, plate, showEnd = true, onOpen }: {
  /** false donde no se sabe si ya se entregó. */
  showEnd?: boolean; transfers: Transfer[]; delivery?: Delivery; plate: string; onOpen: (id: number) => void }) {
  if (!transfers.length) return null;
  const first = transfers[0].from;
  return <section><h3>Historial del pedido</h3>
    <ol className="transfer-line">
      <li><strong>Salió en {first.plate}</strong><small>{first.number} · {first.driver}</small></li>
      {transfers.map(item => { const status = estadoTrasbordo(item); return <li key={item.id}>
        <strong>{item.to ? `Pasó a ${item.to.plate}` : item.type === 'AGENCIA' ? `Entregado a la agencia ${receptorDe(item)}` : `Entregado al camión del cliente ${receptorDe(item)}`}</strong>
        <small>{horaTrasbordo(item.at)} · {MOTIVOS[item.reason]}{item.to && ' · ' + item.to.driver}</small>
        <button type="button" className="dispatch-link" aria-haspopup="dialog" onClick={() => onOpen(item.id)}>{status.tone === 'pending' ? <TransferStatus transfer={item} withText /> : 'Ver evidencias'}</button></li>; })}
      {delivery ? <li><strong>{RESULTADOS[delivery.result].label === 'Completa' ? 'Entregado al cliente' : 'Entrega ' + RESULTADOS[delivery.result].label.toLocaleLowerCase('es')}</strong><small>{horaEntrega(delivery)} · {delivery.plate}</small></li>
        : showEnd && transfers.at(-1)!.to && <li className="is-pending"><strong>En camino al cliente</strong><small>{plate}</small></li>}
    </ol></section>;
}
