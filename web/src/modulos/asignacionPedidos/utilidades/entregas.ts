import type { ClientGeofenceDto } from '../../geocercas/servicios/client-geofences.service';
import type { Delivery, DeliveryResult } from '../tipos/delivery.types';
import type { Order } from '../tipos/dispatch.types';
import type { Transfer } from '../tipos/trasbordo.types';
import { historialDe } from './trasbordos';

export type EstadoReparto = 'SIN_INICIAR' | 'EN_REPARTO' | 'FINALIZADO';
/** Un pedido del camión y cómo se cerró; `order` falta si el pedido es de otro día. */
export type Parada = { key: string; order?: Order; delivery?: Delivery;
  /** Con `passed`, lo que este camión le pasó a otro; si no, lo que entregó al camión del cliente o a la agencia. */
  transfer?: Transfer; passed?: boolean };
export type Reparto = {
  plate: string; stops: Parada[]; attended: number; status: EstadoReparto;
  complete: number; partial: number; failed: number;
  /** Entregados al camión del cliente o a una agencia. */
  handed: number;
  /** Los que siguieron en otro camión nuestro. */
  passed: Parada[];
};

export const RESULTADOS: Record<DeliveryResult, { label: string; tone: 'loaded' | 'pending' | 'danger' }> = {
  COMPLETA: { label: 'Completa', tone: 'loaded' }, PARCIAL: { label: 'Parcial', tone: 'pending' },
  RECHAZADA: { label: 'Rechazada', tone: 'danger' }, NO_REALIZADA: { label: 'No realizada', tone: 'danger' },
};
export const ESTADOS: Record<EstadoReparto, { label: string; plural: string; tone: string }> = {
  EN_REPARTO: { label: 'En reparto', plural: 'En reparto', tone: 'info' },
  FINALIZADO: { label: 'Finalizado', plural: 'Finalizados', tone: 'loaded' },
  SIN_INICIAR: { label: 'Sin iniciar', plural: 'Sin iniciar', tone: 'muted' },
};
const FOTOS: Record<string, string> = { FIRMA: 'Firma del receptor', FOTO_GUIA: 'Foto de la guía', FOTO_PRODUCTO: 'Foto del producto' };
export const nombreFoto = (tipo: string) => FOTOS[tipo] ?? 'Foto';

const hora = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Lima' });
export const horaEntrega = ({ confirmedAt }: Pick<Delivery, 'confirmedAt'>) => hora.format(new Date(confirmedAt));

const fecha = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Lima' });
export const fechaEntrega = ({ confirmedAt }: Pick<Delivery, 'confirmedAt'>) => fecha.format(new Date(confirmedAt));

/** La geocerca con la que el servidor comparó la entrega. */
export const geocercaDelCliente = (geocercas: ClientGeofenceDto[], cliente: number | null, nombre: string | null) => nombre === null || cliente === null ? undefined
  : geocercas.find(item => item.name === nombre && (item.clienteId === cliente || item.otherCustomers?.some(({ id }) => id === cliente)));

/** Dónde estaba el celular al guardar, respecto de la geocerca del cliente. */
export function textoUbicacion({ status, meters }: Delivery['geofence']): { label: string; tone: string } {
  if (status === 'DENTRO') return { label: 'Dentro de la geocerca', tone: 'loaded' };
  if (status === 'FUERA') return { label: `A ${(meters ?? 0) >= 1000 ? ((meters ?? 0) / 1000).toFixed(1) + ' km' : (meters ?? 0) + ' m'} de la geocerca`, tone: 'pending' };
  return { label: status === 'SIN_GEOCERCA' ? 'Cliente sin geocerca' : 'Sin ubicación', tone: 'muted' };
}

const cierre = ({ delivery, transfer }: Parada) => delivery?.confirmedAt ?? transfer?.at ?? '9';

/** Cada camión con sus pedidos del día y lo que ya entregó. Si un pedido se cerró dos veces, vale lo último. */
export function repartos(orders: Order[], deliveries: Delivery[], transfers: Transfer[] = []): Reparto[] {
  const ultima = new Map<number, Delivery>();
  for (const delivery of deliveries) {
    if (delivery.orderId === null) continue;
    const antes = ultima.get(delivery.orderId);
    if (!antes || antes.confirmedAt < delivery.confirmedAt) ultima.set(delivery.orderId, delivery);
  }
  const camiones = new Map<string, Parada[]>();
  const pasados = new Map<string, Parada[]>();
  const agregar = (placa: string, parada: Parada) => camiones.set(placa, [...camiones.get(placa) ?? [], parada]);
  for (const order of orders) {
    if (order.id_vehiculo === null || !order.placa) continue;
    const pasos = historialDe(transfers, order.id_pedido);
    const externo = pasos.find(({ to }) => !to);
    agregar(order.placa.trim(), { key: 'p' + order.id_pedido, order, delivery: ultima.get(order.id_pedido), transfer: externo });
    for (const paso of pasos) {
      const placa = paso.from.plate.trim();
      if (paso.to && placa !== order.placa.trim()) pasados.set(placa, [...pasados.get(placa) ?? [], { key: `t${paso.id}-${order.id_pedido}`, order, transfer: paso, passed: true }]);
    }
    ultima.delete(order.id_pedido);
  }
  // Entregado hoy, pero el pedido es de otro día o ya no figura en el camión
  for (const delivery of ultima.values()) {
    agregar(delivery.plate.trim() || 'Sin placa', { key: 'e' + delivery.id, order: orders.find(item => item.id_pedido === delivery.orderId), delivery });
  }
  for (const placa of pasados.keys()) if (!camiones.has(placa)) camiones.set(placa, []);
  return [...camiones].map(([plate, stops]): Reparto => {
    const contar = (...results: DeliveryResult[]) => stops.filter(({ delivery }) => delivery && results.includes(delivery.result)).length;
    const attended = stops.filter(({ delivery, transfer }) => delivery || transfer).length;
    const passed = pasados.get(plate) ?? [];
    return {
      plate, attended, complete: contar('COMPLETA'), partial: contar('PARCIAL'), failed: contar('RECHAZADA', 'NO_REALIZADA'), passed,
      handed: stops.filter(({ delivery, transfer }) => !delivery && transfer).length,
      // Lo entregado en su orden; lo que falta, al final
      stops: stops.sort((a, b) => cierre(a).localeCompare(cierre(b))),
      status: !attended && !(passed.length && !stops.length) ? 'SIN_INICIAR' : attended < stops.length ? 'EN_REPARTO' : 'FINALIZADO',
    };
  }).sort((a, b) => a.plate.localeCompare(b.plate, 'es'));
}
