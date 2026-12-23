import type { Order } from '../tipos/dispatch.types';
import type { Departure, Schedule, TruckOrder } from '../tipos/schedule.types';

type Programado = Pick<Schedule, 'departures' | 'truckOrders'>;

/**
 * Pedidos de cada viaje de un camión. Un viaje confirmado lleva los de su orden; los que aún no tienen
 * orden van en el primer viaje sin confirmar. Si no hay ninguno, quedan `loose`: en el camión, fuera de toda orden.
 */
export function pedidosPorViaje(trips: Departure[], load: Order[], truckOrders: TruckOrder[]): { byTrip: Map<number, Order[]>; loose: Order[] } {
  const taken = new Set(truckOrders.flatMap(({ orderIds }) => orderIds));
  const free = load.filter(({ id_pedido: id }) => !taken.has(id));
  const draft = trips.find(({ id }) => !truckOrders.some(({ departureId }) => departureId === id));
  const byTrip = new Map(trips.map(({ id }) => {
    const order = truckOrders.find(({ departureId }) => departureId === id);
    return [id, order ? load.filter(item => order.orderIds.includes(item.id_pedido)) : id === draft?.id ? free : []] as const;
  }));
  return { byTrip, loose: draft ? [] : free };
}

/** Camiones que ya no aceptan pedidos: tienen orden confirmada y ningún viaje por confirmar. Con el número de su orden. */
export function camionesCerrados({ departures, truckOrders }: Programado): Map<number, string> {
  return new Map(truckOrders
    .filter(({ vehicleId }) => !departures.some(item => item.vehicleId === vehicleId && !truckOrders.some(({ departureId }) => departureId === item.id)))
    .map(({ vehicleId, number }) => [vehicleId, number]));
}
