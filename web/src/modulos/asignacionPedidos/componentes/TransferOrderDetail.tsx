import { useDispatchBoard } from '../hooks/useDispatchBoard';
import type { Transfer } from '../tipos/trasbordo.types';
import { FloatingWindow } from './FloatingWindow';
import { OrderDetailDialog } from './OrderDetailDialog';

/** Detalle de un pedido trasbordado. El trasbordo no guarda sus productos: se leen de los pedidos de ese día. */
export function TransferOrderDetail({ transfer, orderId, onClose }: { transfer: Transfer; orderId: number; onClose: () => void }) {
  const { board, error } = useDispatchBoard(transfer.date);
  const order = board?.orders.find(({ id_pedido: id }) => id === orderId);
  if (order) return <OrderDetailDialog order={order} tag={null} plate={transfer.from.plate} transfers={[]} backLabel="Volver al trasbordo" onOpenTransfer={() => undefined} onClose={onClose} />;
  const kept = transfer.orders.find(({ id }) => id === orderId);
  return <FloatingWindow title={kept?.client ?? 'Cliente sin nombre'} subtitle={`Pedido #${kept?.number ?? orderId} · ${transfer.from.plate}`} icon="pi pi-box" className="order-detail" onClose={onClose}
    footer={<button type="button" className="dispatch-btn dispatch-btn--primary" onClick={onClose}><i className="pi pi-arrow-left" aria-hidden="true" />Volver al trasbordo</button>}>
    <p className={'dispatch-message' + (error ? ' dispatch-message--error' : '')} role={error ? 'alert' : 'status'}>
      {error || (board ? 'Este pedido ya no está en los pedidos de ese día.' : 'Cargando el pedido…')}</p>
  </FloatingWindow>;
}
