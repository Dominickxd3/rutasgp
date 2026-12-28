import type { Order } from '../tipos/dispatch.types';
import type { TruckOrder } from '../tipos/schedule.types';
import type { Transfer, TransferPhotoType, TransferPlan, TransferReason, TransferType } from '../tipos/trasbordo.types';
import { routeOf } from './order-labels';

/** Ruta «TRANSBORDOS EN LIMA» del ERP. */
const RUTA_TRASBORDOS = '017';

export const MOTIVOS: Record<TransferReason, string> = {
  NO_LLEGA: 'No llega a la zona', EXCESO_CARGA: 'Exceso de carga', FALLA_CAMION: 'Falla del camión', RECOGE_CLIENTE: 'Recoge el cliente', ENVIO_PROVINCIA: 'Envío a provincia', OTRO: 'Otro',
};
export const RECEPTORES: Record<TransferType, { label: string; detail: string; icon: string; reason: TransferReason }> = {
  PROPIO: { label: 'Camión nuestro', detail: 'Otro camión continúa el reparto', icon: 'pi pi-truck', reason: 'NO_LLEGA' },
  CLIENTE: { label: 'Camión del cliente', detail: 'El cliente recoge su mercadería', icon: 'pi pi-user', reason: 'RECOGE_CLIENTE' },
  AGENCIA: { label: 'Agencia a provincia', detail: 'Una agencia hace el envío', icon: 'pi pi-send', reason: 'ENVIO_PROVINCIA' },
};
const FOTOS: Record<TransferPhotoType, string> = {
  ENTREGA: 'Mercadería al entregar', RECEPCION: 'Mercadería al recibir', MERCADERIA: 'Foto de la mercadería', GUIA: 'Guía firmada', COMPROBANTE: 'Comprobante de envío',
};
export const nombreFotoTrasbordo = (tipo: TransferPhotoType) => FOTOS[tipo];
export const fotosDe = (tipo: TransferType): TransferPhotoType[] =>
  tipo === 'PROPIO' ? ['ENTREGA', 'RECEPCION'] : ['MERCADERIA', tipo === 'CLIENTE' ? 'GUIA' : 'COMPROBANTE'];

const reloj = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Lima' });
export const horaTrasbordo = (at: string) => reloj.format(new Date(at));
/** Quién recibió, en pocas palabras. */
export const receptorDe = (t: Transfer) => t.to?.plate ?? t.agency ?? t.plate ?? 'Sin dato';
export const estadoTrasbordo = (t: Transfer): { label: string; tone: string } => t.cancelled ? { label: 'Anulado', tone: 'muted' }
  : t.missing.length ? { label: 'Falta evidencia', tone: 'pending' } : t.received?.ok === false ? { label: 'Con observación', tone: 'danger' } : { label: 'Completo', tone: 'loaded' };
export const distancia = (meters: number) => meters >= 1000 ? (meters / 1000).toFixed(1) + ' km' : meters + ' m';
/** Más allá de esto conviene confirmar que de verdad se juntaron. */
export const LEJOS_M = 500;

/** Trasbordos vigentes de un pedido, del primero al último: A → B → C. */
export const historialDe = (transfers: Transfer[], orderId: number) => transfers
  .filter(t => !t.cancelled && t.orders.some(({ id }) => id === orderId)).sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);

/** Si el pedido saldrá para trasbordo: lo que marcó una persona manda sobre su ruta. */
export function previstoDe(order: Order, plans: TransferPlan[]): { to: 'CLIENTE' | 'AGENCIA' | null; agency: string | null; place: string | null } | null {
  const plan = plans.find(({ orderId }) => orderId === order.id_pedido);
  if (plan) return plan.to === 'NINGUNO' ? null : { to: plan.to, agency: plan.agency, place: plan.place };
  return routeOf(order) === RUTA_TRASBORDOS ? { to: null, agency: null, place: null } : null;
}
/** Pedidos de un camión que faltan pasar a otro vehículo; `orderId` null = todavía sin orden de despacho. */
export type PorTrasbordar = { vehicleId: number; orderId: number | null; orders: Order[] };
/** Agrupa por camión y orden lo previsto que nadie registró. `unassigned` son los que aún no tienen camión. */
export function porTrasbordar(orders: Order[], truckOrders: TruckOrder[], transfers: Transfer[], plans: TransferPlan[]): { groups: PorTrasbordar[]; unassigned: Order[] } {
  const pending = orders.filter(order => previstoDe(order, plans) && !historialDe(transfers, order.id_pedido).length);
  const groups = new Map<string, PorTrasbordar>();
  for (const order of pending) {
    const vehicleId = order.id_vehiculo;
    if (!vehicleId) continue;
    const orderId = truckOrders.find(item => item.vehicleId === vehicleId && item.orderIds.includes(order.id_pedido))?.id ?? null;
    const key = vehicleId + '-' + orderId;
    const group = groups.get(key);
    if (group) group.orders.push(order); else groups.set(key, { vehicleId, orderId, orders: [order] });
  }
  return { groups: [...groups.values()].sort((a, b) => b.orders.length - a.orders.length || a.vehicleId - b.vehicleId), unassigned: pending.filter(order => !order.id_vehiculo) };
}
/** Una sola etiqueta; `title` dice si ya se pasó o falta, y a quién. */
export type TransferTag = { label: 'Pedido con trasbordo'; title: string };
export function etiquetaDe(order: Order, transfers: Transfer[], plans: TransferPlan[]): TransferTag | null {
  const ultimo = historialDe(transfers, order.id_pedido).at(-1);
  if (ultimo) return { label: 'Pedido con trasbordo', title: ultimo.to ? `Ya se pasó: vino de ${ultimo.from.plate}, ${horaTrasbordo(ultimo.at)}` : `Ya se pasó: ${ultimo.from.plate} lo entregó a ${receptorDe(ultimo)}, ${horaTrasbordo(ultimo.at)}` };
  const previsto = previstoDe(order, plans);
  if (!previsto) return null;
  const quien = previsto.to === 'AGENCIA' ? 'a la agencia ' + (previsto.agency ?? '') : previsto.to === 'CLIENTE' ? 'al camión del cliente' : 'su ruta es de trasbordos';
  return { label: 'Pedido con trasbordo', title: 'Falta pasarlo: ' + quien.trim() + (previsto.place ? ' · ' + previsto.place : ' · falta indicar el punto de encuentro') };
}
