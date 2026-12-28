import { useState } from 'react';
import { notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { GoogleMapsLogo } from '../../../compartido/mapas/GoogleMapsLogo';
import { useSession } from '../../acceso/contexto/SessionContext';
import { ChecklistPhoto } from '../../checklist/componentes/ChecklistPhoto';
import { cancelTransfer, transferPhotoUrl } from '../servicios/trasbordos.service';
import type { Transfer, TransferTruck } from '../tipos/trasbordo.types';
import { aTitulo } from '../utilidades/dispatch-format';
import { kg } from '../utilidades/order-labels';
import { distancia, estadoTrasbordo, fotosDe, horaTrasbordo, LEJOS_M, MOTIVOS, nombreFotoTrasbordo, receptorDe } from '../utilidades/trasbordos';
import { FloatingWindow } from './FloatingWindow';
import { LargePhoto } from './LargePhoto';
import { TransferOrderDetail } from './TransferOrderDetail';
import './deliveries.scss';
import './transfers.scss';

const maps = ({ latitude, longitude }: { latitude: number; longitude: number }) => `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

/** Quién entregó, quién recibió y las pruebas de un trasbordo. */
export function TransferDetail({ transfer, onChanged, onClose }: { transfer: Transfer; onChanged: () => void; onClose: () => void }) {
  const isAdmin = Boolean(useSession().user?.canEdit);
  const [large, setLarge] = useState<string | null>(null);
  /** Pedido cuyo detalle está abierto en lugar del trasbordo. */
  const [orderId, setOrderId] = useState<number | null>(null);
  /** null = no se está anulando. */
  const [reason, setReason] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { id, type, from, to, orders, photos, cancelled, received, meters } = transfer;
  const status = estadoTrasbordo(transfer);
  const shown = photos.find(photo => photo.id === large);
  const place = from.position ?? to?.position;

  async function cancel() {
    if (!reason?.trim()) return;
    setSaving(true);
    try {
      await cancelTransfer(id, reason.trim());
      notifySuccess('Trasbordo anulado', to ? `Los pedidos volvieron a ${from.plate}.` : 'Queda en el historial con su motivo.');
      onChanged();
      setReason(null);
    } catch (failure) {
      notifyError('No se anuló el trasbordo', (failure as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const crew = (title: string, truck: TransferTruck) => <div><dt>{title}</dt><dd>{truck.plate}</dd>
    <small>{truck.number}<br />{truck.driver}{truck.assistant && <><br />{truck.assistant}</>}</small></div>;

  return <><FloatingWindow title={`${from.plate} → ${receptorDe(transfer)}`} subtitle={`Trasbordo · ${transfer.date.split('-').reverse().join('/')}, ${horaTrasbordo(transfer.at)}`} icon="pi pi-arrow-right-arrow-left"
    className={'delivery-detail' + (orderId === null ? '' : ' is-behind')} onClose={onClose} tag={<span className={'dispatch-tag dispatch-tag--' + status.tone}>{status.label}</span>}
    footer={isAdmin && !cancelled && (reason === null ? <button type="button" className="dispatch-btn" onClick={() => setReason('')}>Anular trasbordo</button> : <>
      <button type="button" className="dispatch-btn" disabled={saving} onClick={() => setReason(null)}>No anular</button>
      <button type="button" className="dispatch-btn dispatch-btn--primary" disabled={saving || !reason.trim()} onClick={() => void cancel()}>{saving ? 'Anulando…' : 'Confirmar anulación'}</button></>)}>
    <div className="delivery-body">
      {cancelled && <p className="dispatch-form__warn">Anulado por {cancelled.by} a las {horaTrasbordo(cancelled.at)}: {cancelled.reason}</p>}
      {reason !== null && <label className="transfer-cancel">¿Por qué se anula?<input type="text" maxLength={300} autoFocus value={reason} disabled={saving} onChange={event => setReason(event.target.value)} />
        <small>{to ? `Los pedidos volverán a la orden de ${from.plate}, si ${to.plate} todavía no los entregó.` : 'Los pedidos volverán a quedar pendientes en el camión.'}</small></label>}
      <dl className="delivery-crew transfer-crew">
        {crew('Entregó', from)}
        {to ? crew('Recibió', to) : <div><dt>{type === 'AGENCIA' ? 'Recibió la agencia' : 'Recibió el cliente'}</dt><dd>{receptorDe(transfer)}</dd>
          <small>{[transfer.receiver, transfer.document && 'DNI ' + transfer.document, transfer.agency && transfer.plate && 'Placa ' + transfer.plate, transfer.voucher && 'Comprobante ' + transfer.voucher].filter(Boolean).map(line => <span key={line as string}>{line}</span>)}</small></div>}
        <div><dt>Motivo</dt><dd>{MOTIVOS[transfer.reason]}</dd>{transfer.note && <small>{transfer.note}</small>}</div>
        <div><dt>Lugar</dt><dd>{place ? <a href={maps(place)} target="_blank" rel="noreferrer" className="dispatch-btn transfer-map"><GoogleMapsLogo />Ver en Google Maps</a> : 'Sin GPS a esa hora'}</dd>
          {to && <small className={meters !== null && meters > LEJOS_M ? 'dispatch-changed' : ''}>{meters === null ? 'No se pudo medir la distancia entre los camiones' : `Los camiones estaban a ${distancia(meters)}`}</small>}</div>
      </dl>
      <section><h3>Evidencias</h3>
        <ul className="delivery-photos">{fotosDe(type).map(kind => {
          const own = photos.filter(photo => photo.type === kind);
          return own.length ? own.map(photo => <li key={photo.id}><button type="button" aria-haspopup="dialog" aria-label={'Ampliar: ' + nombreFotoTrasbordo(kind)} onClick={() => setLarge(photo.id)}>
            <ChecklistPhoto url={transferPhotoUrl(id, photo.id)} alt={nombreFotoTrasbordo(kind)} small /></button>
            <strong>{nombreFotoTrasbordo(kind)}<small>{photo.by} · {horaTrasbordo(photo.takenAt ?? photo.at)}</small></strong></li>)
            : <li key={kind}><div className="transfer-waiting"><i className="pi pi-mobile" aria-hidden="true" />
              <span>{cancelled ? 'Sin foto' : `La envía el chofer de ${kind === 'RECEPCION' ? to?.plate : from.plate} desde la app`}</span></div>
              <strong>{nombreFotoTrasbordo(kind)}<small>{cancelled ? '' : 'Falta'}</small></strong></li>;
        })}</ul></section>
      {to && <section><h3>Recepción en la app</h3><p className="delivery-detail__box">{received
        ? `${received.ok ? 'Conforme' : 'Con observación'} · ${received.by}, ${horaTrasbordo(received.at)}${received.note ? ': ' + received.note : ''}` : `El chofer de ${to.plate} todavía no confirma en la app.`}</p></section>}
      <section><h3>{orders.length === 1 ? '1 pedido' : orders.length + ' pedidos'}</h3>
        <ul className="trip-orders">{orders.map(order => <li key={order.id}><button type="button" aria-haspopup="dialog" onClick={() => setOrderId(order.id)}>
          <span><strong>{order.client ?? 'Cliente sin nombre'}</strong><small>#{order.number ?? order.id}{order.zone && ' · ' + aTitulo(order.zone)}</small></span>
          <span className="trip-orders__weight"><strong>{order.weightKg ? kg(order.weightKg) : 'Por pesar'}</strong></span>
          <i className="pi pi-chevron-right" aria-hidden="true" /></button></li>)}</ul></section>
      <p className="dispatch-trip__hint">Lo registró {transfer.registeredBy} a las {horaTrasbordo(transfer.registeredAt)}.</p>
    </div>
    {shown && <LargePhoto url={transferPhotoUrl(id, shown.id)} title={nombreFotoTrasbordo(shown.type)} onClose={() => setLarge(null)} />}
  </FloatingWindow>
    {orderId !== null && <TransferOrderDetail transfer={transfer} orderId={orderId} onClose={() => setOrderId(null)} />}
  </>;
}
