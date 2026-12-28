import { useEffect, useState } from 'react';
import { notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { dispatchRequest } from '../servicios/dispatch.service';
import type { Order } from '../tipos/dispatch.types';
import type { DeliveryPoint, OrderPlace } from '../tipos/punto.types';
import { clientOf } from '../utilidades/order-labels';
import { FloatingWindow } from './FloatingWindow';
import './deliveries.scss';
import './place.scss';

const mapa = ({ latitude, longitude }: DeliveryPoint) => `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

/** Puntos de entrega del cliente: a cuál va este pedido y, si hace falta, elegir otro. */
export function PlaceDialog({ order, place, sameLocal, ready, onSaved, onClose }: {
  order: Order; place: OrderPlace; sameLocal: number[]; ready: boolean; onSaved: () => void; onClose: () => void;
}) {
  const [points, setPoints] = useState<DeliveryPoint[] | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number | null>(place.point?.id ?? null);
  const [together, setTogether] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generation, setGeneration] = useState(0);
  useCambios(['puntos'], () => setGeneration(current => current + 1));

  useEffect(() => {
    const controller = new AbortController();
    dispatchRequest<DeliveryPoint[]>('/points/client?id=' + place.clientId, { signal: controller.signal })
      .then(list => { setPoints(list); setError(''); }, failure => { if (!controller.signal.aborted) setError((failure as Error).message); });
    return () => controller.abort();
  }, [place.clientId, generation]);

  async function save(pointId: number | null) {
    const orders = [order.id_pedido, ...(together ? sameLocal : [])];
    setSaving(true);
    try {
      await dispatchRequest('/points/choose', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orders, pointId }) });
      notifySuccess(pointId === null ? 'Punto automático' : 'Punto de entrega guardado',
        orders.length === 1 ? `Pedido ${order.numero}.` : `${orders.length} pedidos.`);
      onSaved();
      onClose();
    } catch (failure) {
      notifyError('No se guardó el punto', (failure as Error).message);
      setSaving(false);
    }
  }

  const approved = points?.some(({ status }) => status === 'VALIDADO');
  // Pudo anularse o volver a revisión con la ventana abierta
  const valid = points?.some(({ id, status }) => id === selected && status === 'VALIDADO');
  return <FloatingWindow title={'Punto de entrega del pedido ' + order.numero} subtitle={clientOf(order)} icon="pi pi-map-marker" className="place-window" onClose={onClose}
    footer={approved && ready ? <>
      {place.chosen && <button type="button" className="dispatch-btn" disabled={saving} onClick={() => void save(null)}>Usar el automático</button>}
      <button type="button" className="dispatch-btn dispatch-btn--primary" disabled={saving || !valid || (selected === place.point?.id && !together)}
        onClick={() => void save(selected)}>{saving ? 'Guardando…' : 'Guardar punto'}</button></> : undefined}>
    <div className="place">
      <dl className="place__order">
        <div><dt>Dirección del pedido</dt><dd>{[place.address, place.district].filter(Boolean).join(', ') || 'Sin dirección'}</dd></div>
        {place.notes && <div><dt>Observación</dt><dd>{place.notes}</dd></div>}
      </dl>

      {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
      {!points && !error && <p className="place__note" role="status">Cargando los puntos…</p>}
      {points?.length === 0 && <p className="place__note">Este cliente todavía no tiene puntos. El vendedor los registra en GP Comercial y el jefe los aprueba.
        Mientras tanto, el chofer recibe la dirección del pedido.</p>}
      {points && points.length > 0 && <fieldset className="place__points">
        <legend>{points.length === 1 ? 'Punto del cliente' : '¿A cuál de los ' + points.length + ' puntos va?'}</legend>
        {points.map(point => {
          const ok = point.status === 'VALIDADO';
          return <div key={point.id} className={'place__point' + (selected === point.id ? ' is-selected' : '') + (ok ? '' : ' is-pending')}>
            <label>
              <input type="radio" name="punto" checked={selected === point.id} disabled={!ok || !ready || saving} onChange={() => setSelected(point.id)} />
              <span className="place__text">
                <strong>{point.name}</strong>
                <span>{[point.address, point.district].filter(Boolean).join(', ')}</span>
                {point.schedule && <span className="place__hours"><i className="pi pi-clock" aria-hidden="true" />{point.schedule}</span>}
                {!ok ? <span className="dispatch-tag dispatch-tag--pending">Por aprobar</span>
                  : place.point?.id === point.id && <span className="dispatch-tag dispatch-tag--info">{place.chosen ? 'Elegido por ustedes' : 'Automático'}</span>}
              </span>
            </label>
            {point.latitude !== null && <a href={mapa(point)} target="_blank" rel="noreferrer" title="Ver en Google Maps" aria-label={'Ver en Google Maps ' + point.name}>
              <i className="pi pi-map" aria-hidden="true" />Mapa</a>}
          </div>;
        })}
      </fieldset>}
      {approved && !ready && <p className="place__note">Para elegir otro punto falta activarlo en la base de datos.</p>}
      {approved && ready && sameLocal.length > 0 && <label className="place__together"><input type="checkbox" checked={together} disabled={saving}
        onChange={event => setTogether(event.target.checked)} />
        {sameLocal.length === 1 ? 'Aplicar también al otro pedido' : `Aplicar también a los otros ${sameLocal.length} pedidos`} de este cliente que van al mismo lugar</label>}
    </div>
  </FloatingWindow>;
}
