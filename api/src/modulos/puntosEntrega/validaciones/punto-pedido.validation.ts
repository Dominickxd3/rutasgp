import { BadRequestException } from '@nestjs/common';

const esId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;

/** AAAA-MM-DD → AAAAMMDD, como guarda la fecha el ERP. */
export function leerDia(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const dia = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(dia.getTime()) && dia.toISOString().startsWith(value)) return value.replaceAll('-', '');
  }
  throw new BadRequestException('Indique una fecha válida.');
}

/** `pointId` en null quita lo elegido a mano y vuelve a lo que dice el pedido. */
export function leerEleccion(body: unknown): { orders: number[]; pointId: number | null } {
  const { orders, pointId } = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(orders) || !orders.length || orders.length > 100 || !orders.every(esId) || new Set(orders).size !== orders.length) {
    throw new BadRequestException('Indique entre 1 y 100 pedidos.');
  }
  if (pointId !== null && !esId(pointId)) throw new BadRequestException('Elija el punto de entrega.');
  return { orders, pointId };
}

export function leerCliente(value: unknown): number {
  const id = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : null;
  if (!esId(id)) throw new BadRequestException('Cliente inválido.');
  return id;
}
