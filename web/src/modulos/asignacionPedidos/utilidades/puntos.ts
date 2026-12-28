import type { OrderPlace } from '../tipos/punto.types';

/** Qué falta para que el pedido tenga su punto; null = ya lo tiene. */
export const FALTA: Record<OrderPlace['status'], string | null> = {
  LISTO: null, ELEGIR: 'Elegir punto', POR_APROBAR: 'Punto por aprobar', FALTA_UBICAR: 'Sin punto en el mapa',
};

export const lugarDe = (place: OrderPlace) => place.point?.name
  ?? ([place.address, place.district].filter(Boolean).join(', ') || 'Sin dirección');

/** Dos pedidos van al mismo lugar si comparten punto o, sin punto, cliente y local. */
export const claveLugar = (place: OrderPlace) => place.point ? `p${place.point.id}` : `c${place.clientId}-${place.localCode ?? ''}`;

export const contarLugares = (ids: number[], places: Map<number, OrderPlace>) =>
  new Set(ids.flatMap((id) => { const place = places.get(id); return place ? [claveLugar(place)] : []; })).size;

/** Los demás pedidos del cliente que hoy van al mismo local. */
export const mismoLocal = (place: OrderPlace, places: Map<number, OrderPlace>) => [...places.values()]
  .filter((otro) => otro.orderId !== place.orderId && otro.clientId === place.clientId && claveLugar(otro) === claveLugar(place))
  .map(({ orderId }) => orderId);

export const coincideLugar = (place: OrderPlace | undefined, term: string) => !!place
  && [place.point?.name, place.point?.address, place.address, place.district, place.notes]
    .some((texto) => texto?.toLocaleLowerCase('es').includes(term));
