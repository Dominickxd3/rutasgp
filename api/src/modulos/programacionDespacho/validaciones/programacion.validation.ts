import { BadRequestException } from '@nestjs/common';
import type { NuevaSalida } from '../tipos/programacion.types';

const esId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;

export function leerFecha(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)) return value;
  }
  throw new BadRequestException('Indique una fecha válida.');
}

export function leerCamion(body: unknown): { date: string; vehicleId: number } {
  const { date, vehicleId } = (body ?? {}) as Record<string, unknown>;
  if (!esId(vehicleId)) throw new BadRequestException('Elija el camión.');
  return { date: leerFecha(date), vehicleId };
}

/** Los parámetros de la dirección llegan como texto. */
export function leerVehiculo(value: unknown): number {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null;
  if (!esId(id)) throw new BadRequestException('Elija el camión.');
  return id;
}

const esHora = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** El viaje que se corrige o se quita. Una página abierta desde antes no lo envía: debe recargarse. */
export function leerIdSalida(body: unknown): number | null {
  const { departureId } = (body ?? {}) as Record<string, unknown>;
  if (departureId !== null && !esId(departureId)) throw new BadRequestException('Recargue la página y vuelva a intentar.');
  return departureId;
}

export function leerSalida(body: unknown): NuevaSalida {
  const { time, returnTime = null, driverId, assistantId = null } = (body ?? {}) as Record<string, unknown>;
  const camion = leerCamion(body);
  if (!esHora(time)) throw new BadRequestException('Indique la hora de salida.');
  if (returnTime !== null && (!esHora(returnTime) || returnTime === time)) throw new BadRequestException('La hora de retorno no es válida.');
  if (!esId(driverId)) throw new BadRequestException('Elija el chofer.');
  if (assistantId !== null && !esId(assistantId)) throw new BadRequestException('El auxiliar elegido no es válido.');
  return { ...camion, departureId: leerIdSalida(body), time, returnTime, driverId, assistantId };
}
