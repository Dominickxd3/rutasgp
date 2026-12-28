import type { PedidoLugar, PuntoCliente, PuntoResuelto } from '../tipos/punto-entrega.types';

/**
 * A qué punto va un pedido: el que eligió una persona, el de su local o el único del cliente.
 * Nunca adivina entre varios ni usa uno sin aprobar. `puntos` son los activos de ese cliente.
 */
export function resolverPunto(pedido: PedidoLugar, puntos: PuntoCliente[], elegido: number | null = null): PuntoResuelto {
  const aprobado = (punto: PuntoCliente) => punto.status === 'VALIDADO' && punto.latitude !== null && punto.longitude !== null;
  // Si lo elegido está en revisión, espera: no se manda el camión a otro lugar. Si se anuló, vuelve a lo que dice el pedido
  const manual = puntos.find((punto) => punto.id === elegido);
  if (manual) return aprobado(manual) ? { status: 'LISTO', chosen: true, point: manual } : { status: 'POR_APROBAR', chosen: true, point: null };

  const unico = puntos.length === 1 ? puntos[0] : null;
  const candidato = pedido.localCode === null ? unico
    : puntos.find((punto) => punto.localCode === pedido.localCode)
      // Sin código en el punto solo vale si el cliente tiene un único local: no hay otro con el que confundirlo
      ?? (unico && unico.localCode === null && pedido.clientLocals <= 1 ? unico : null);
  if (candidato) return aprobado(candidato)
    ? { status: 'LISTO', chosen: false, point: candidato } : { status: 'POR_APROBAR', chosen: false, point: null };
  if (pedido.localCode !== null || !puntos.length) return { status: 'FALTA_UBICAR', chosen: false, point: null };
  return { status: puntos.some(aprobado) ? 'ELEGIR' : 'POR_APROBAR', chosen: false, point: null };
}
