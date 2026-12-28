import type { Order } from '../tipos/dispatch.types';
import type { Transfer, TransferPhotoType, TransferPlan, TransferReason, TransferType } from '../tipos/trasbordo.types';
import { aTitulo } from './dispatch-format';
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
export type TransferTag = { label: string; title: string; tone: 'transfer' | 'loaded' };
export function etiquetaDe(order: Order, transfers: Transfer[], plans: TransferPlan[]): TransferTag | null {
  const ultimo = historialDe(transfers, order.id_pedido).at(-1);
  if (ultimo) return { label: 'Trasbordado', tone: 'loaded', title: ultimo.to ? `Vino de ${ultimo.from.plate}, ${horaTrasbordo(ultimo.at)}` : `${ultimo.from.plate} lo entregó a ${receptorDe(ultimo)}, ${horaTrasbordo(ultimo.at)}` };
  const previsto = previstoDe(order, plans);
  if (!previsto) return null;
  const quien = previsto.to === 'AGENCIA' ? 'A la agencia ' + (previsto.agency ?? '') : previsto.to === 'CLIENTE' ? 'Al camión del cliente' : 'Su ruta es de trasbordos';
  return { label: 'Va a trasbordo', tone: 'transfer', title: quien.trim() + (previsto.place ? ' · ' + previsto.place : ' · Falta indicar el punto de encuentro') };
}

export type Conteo = { name: string; orders: number };
function contar(pares: string[]): Conteo[] {
  const total = new Map<string, number>();
  for (const name of pares) total.set(name, (total.get(name) ?? 0) + 1);
  return [...total].map(([name, orders]) => ({ name, orders })).sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name, 'es'));
}
/** Dónde, con qué camión y por qué se trasborda más. Cuenta pedidos y deja fuera lo anulado. */
export function resumen(transfers: Transfer[]) {
  const pedidos = transfers.filter(t => !t.cancelled).flatMap(t => t.orders.map(order => ({ t, order })));
  return {
    orders: pedidos.length,
    zones: contar(pedidos.map(({ order }) => aTitulo(order.zone ?? '') || 'Sin ruta')),
    trucks: contar(pedidos.map(({ t }) => t.from.plate)),
    reasons: contar(pedidos.map(({ t }) => MOTIVOS[t.reason])),
  };
}
