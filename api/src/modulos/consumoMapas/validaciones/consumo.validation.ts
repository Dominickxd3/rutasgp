import { BadRequestException } from '@nestjs/common';

import { type Servicio, SERVICIOS } from '../tipos/consumo.types';
import { FORMATO_CLAVE } from '../utilidades/archivo-clave';

export function leerClave(body: unknown): string {
  const { key } = (body ?? {}) as Record<string, unknown>;
  const clave = typeof key === 'string' ? key.trim() : '';
  if (!FORMATO_CLAVE.test(clave)) throw new BadRequestException('Esa no parece una clave de Google Maps. Cópiala completa, sin espacios.');
  return clave;
}

export function leerConsulta(body: unknown): { servicio: Servicio; rechazada: boolean } {
  const { service, rejected } = (body ?? {}) as Record<string, unknown>;
  const servicio = SERVICIOS.find((uno) => uno === service);
  if (!servicio) throw new BadRequestException('El servicio no es válido.');
  return { servicio, rechazada: rejected === true };
}
