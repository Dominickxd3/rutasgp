import type { Transfer } from '../tipos/trasbordo.types';
import { estadoTrasbordo } from '../utilidades/trasbordos';
import './transfers.scss';

/** Estado de un trasbordo. Si le faltan fotos es un «!» en un círculo rojo; `withText` agrega el texto al lado. */
export function TransferStatus({ transfer, withText = false }: { transfer: Transfer; withText?: boolean }) {
  const { label, tone } = estadoTrasbordo(transfer);
  if (tone !== 'pending') return <span className={'dispatch-tag dispatch-tag--' + tone}>{label}</span>;
  return <span className="transfer-alert" title={label}><b aria-hidden="true">!</b><span className={withText ? '' : 'dispatch-sr'}>{label}</span></span>;
}
