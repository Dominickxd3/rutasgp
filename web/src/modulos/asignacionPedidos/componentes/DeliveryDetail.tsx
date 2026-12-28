import { GoogleMapsLogo } from '../../../compartido/mapas/GoogleMapsLogo';
import { useEffect, useMemo, useState } from 'react';
import { AccessMap } from '../../accesosApp/componentes/AccessMap';
import type { AccessLocation } from '../../accesosApp/servicios/access.service';
import { ChecklistPhoto } from '../../checklist/componentes/ChecklistPhoto';
import { fetchClientGeofences, type ClientGeofenceDto } from '../../geocercas/servicios/client-geofences.service';
import { deliveryPdfUrl, deliveryPhotoUrl } from '../servicios/delivery.service';
import type { Delivery } from '../tipos/delivery.types';
import type { Transfer } from '../tipos/trasbordo.types';
import { aTitulo } from '../utilidades/dispatch-format';
import { fechaEntrega, geocercaDelCliente, horaEntrega, nombreFoto, RESULTADOS, textoUbicacion, type Parada } from '../utilidades/entregas';
import { kg, productsOf, routeLabel } from '../utilidades/order-labels';
import { historialDe } from '../utilidades/trasbordos';
import { FloatingWindow } from './FloatingWindow';
import { LargePhoto } from './LargePhoto';
import { OrderTimeline } from './OrderTimeline';
import { TransferDetail } from './TransferDetail';
import { closedBy, nameOf, numberOf } from './TruckDeliveriesDialog';

/** Todo lo que el chofer registró de un pedido. */
export function DeliveryDetail({ stop, plate, transfers, onChanged, onClose }: { stop: Parada; plate: string; transfers: Transfer[]; onChanged: () => void; onClose: () => void }) {
  const [opened, setOpened] = useState<number | null>(null);
  const path = stop.order ? historialDe(transfers, stop.order.id_pedido) : [];
  const transfer = path.find(({ id }) => id === opened);
  const { order, delivery } = stop;
  const result = delivery && RESULTADOS[delivery.result];
  const group = aTitulo(order?.grupo_nombre ?? '');

  return <><FloatingWindow title="Detalle de entrega" subtitle={`${plate} / Pedido #${numberOf(stop)}`} className="delivery-detail" onClose={onClose}
    tag={<span className={'dispatch-tag dispatch-tag--' + (result?.tone ?? (stop.transfer ? 'loaded' : 'muted'))}>{result?.label ?? closedBy(stop) ?? 'Pendiente'}</span>}
    footer={delivery && <a className="dispatch-btn" href={deliveryPdfUrl(delivery.id)} download><i className="pi pi-download" aria-hidden="true" /> Constancia en PDF</a>}>
    <div className="delivery-body">
      <div><h3 className="delivery-detail__client">{nameOf(stop)}</h3>
        <p className="delivery-detail__sub">{order ? [group && 'Cliente ' + group.toLocaleLowerCase('es'), routeLabel(order)].filter(Boolean).join(' · ') : 'Pedido de otro día'}</p></div>
      {order && <dl className="delivery-crew">
        <div><dt>{productsOf(order).length > 1 ? 'Productos' : 'Producto'}</dt><dd>{productsOf(order).map((product, index) => <span key={index}>{product}</span>)}</dd></div>
        <div><dt>Peso del pedido</dt><dd>{kg(order.peso_neto)}</dd></div>
      </dl>}
      <OrderTimeline transfers={path} delivery={delivery} plate={stop.order?.placa?.trim() ?? plate} onOpen={setOpened} />
      {delivery ? <Evidence delivery={delivery} /> : !stop.transfer && <p className="delivery-detail__pending">Este pedido todavía no se entrega. Aquí aparecerán las fotos, la firma y la ubicación.</p>}
    </div>
  </FloatingWindow>
    {transfer && <TransferDetail key={transfer.id} transfer={transfer} onChanged={onChanged} onClose={() => setOpened(null)} />}
  </>;
}

function Evidence({ delivery }: { delivery: Delivery }) {
  const { id, confirmedAt, receiver, notes, position, geofence, customerId } = delivery;
  const [large, setLarge] = useState<string | null>(null);
  const [geofences, setGeofences] = useState<ClientGeofenceDto[] | null>(null);
  // Sin las geocercas el punto se ve igual: solo falta el contorno
  useEffect(() => {
    let active = true;
    fetchClientGeofences().then(list => { if (active) setGeofences(list); }, () => { if (active) setGeofences([]); });
    return () => { active = false; };
  }, []);
  const area = useMemo(() => geocercaDelCliente(geofences ?? [], customerId, geofence.name)?.geometry ?? null, [geofences, customerId, geofence.name]);
  const { latitude, longitude, accuracyMeters } = position ?? {};
  // La lista se vuelve a leer sola: el mapa solo se mueve si cambia el punto
  const location = useMemo((): AccessLocation | null => latitude === undefined || longitude === undefined ? null
    : { latitude, longitude, accuracyM: accuracyMeters ?? null, source: 'GPS_CELULAR', at: confirmedAt }, [latitude, longitude, accuracyMeters, confirmedAt]);

  const photos = delivery.photos.filter(({ type }) => type !== 'FIRMA')
    .sort((a, b) => Number(b.type === 'FOTO_PRODUCTO') - Number(a.type === 'FOTO_PRODUCTO'));
  const signature = delivery.photos.find(({ type }) => type === 'FIRMA');
  const place = textoUbicacion(geofence);
  const old = position && position.ageSeconds > 60 ? Math.round(position.ageSeconds / 60) : 0;
  const shown = delivery.photos.find(item => item.id === large);
  const image = (photoId: string, type: string) => <button type="button" aria-haspopup="dialog" aria-label={'Ampliar: ' + nombreFoto(type)} onClick={() => setLarge(photoId)}>
    <ChecklistPhoto url={deliveryPhotoUrl(id, photoId)} alt={nombreFoto(type)} small /></button>;

  return <>
    <section><h3>Registro de entrega</h3>
      <dl className="delivery-facts">
        <div><dt>Fecha</dt><dd>{fechaEntrega(delivery)}</dd></div>
        <div><dt>Hora de entrega</dt><dd>{horaEntrega(delivery)}</dd></div>
        <div><dt>Recibido por</dt><dd>{receiver?.trim() || 'Sin nombre'}</dd></div>
      </dl></section>
    <section><h3>Evidencias fotográficas</h3>
      {photos.length > 0 ? <ul className="delivery-photos">{photos.map(({ id: photoId, type }) => <li key={photoId}>{image(photoId, type)}<strong>{nombreFoto(type)}<small><i className="pi pi-search-plus" aria-hidden="true" /> Toque la foto para ampliarla</small></strong></li>)}</ul>
        : <p className="delivery-detail__box">Todavía no llegan fotos del celular.</p>}</section>
    <section className="delivery-card"><header><h3>Firma del receptor</h3>
      <span className={'dispatch-tag dispatch-tag--' + (signature ? 'loaded' : 'muted')}>{signature ? 'Registrada' : 'Sin firma'}</span></header>
      {signature && <div className="delivery-sign">{image(signature.id, 'FIRMA')}</div>}</section>
    <section><h3>Ubicación registrada</h3>
      <div className="delivery-card delivery-place">
        {location && geofences && <AccessMap location={location} area={area} label="Lugar donde se guardó la entrega y geocerca del cliente" />}
        <div className="delivery-place__foot"><div><strong className={'is-' + place.tone}><i className={'pi ' + (geofence.status === 'DENTRO' ? 'pi-check-circle' : geofence.status === 'FUERA' ? 'pi-exclamation-circle' : 'pi-map-marker')} aria-hidden="true" /> {place.label}</strong>
          {position && <small>{position.accuracyMeters !== null && `Precisión GPS: ${Math.round(position.accuracyMeters)} metros · `}{old > 0 ? `Última posición conocida, de ${old} min antes` : 'Registrado a las ' + horaEntrega(delivery)}</small>}</div>
          {position && <a className="dispatch-btn" href={`https://www.google.com/maps/search/?api=1&query=${position.latitude},${position.longitude}`} target="_blank" rel="noreferrer"
            aria-label="Abrir la ubicación de la entrega en Google Maps"><GoogleMapsLogo /> Ver en Google Maps</a>}</div>
      </div></section>
    <section><h3>Observaciones</h3><p className="delivery-detail__box">{notes?.trim() || 'Sin observaciones.'}</p></section>
    {shown && <LargePhoto url={deliveryPhotoUrl(id, shown.id)} title={nombreFoto(shown.type)} onClose={() => setLarge(null)} />}
  </>;
}
