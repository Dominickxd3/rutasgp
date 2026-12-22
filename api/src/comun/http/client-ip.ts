import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

interface PeticionConIp { ip?: string; headers: Record<string, string | string[] | undefined> }

/** Quita el puerto («1.2.3.4:5678», «[::1]:80») y el prefijo IPv4 en IPv6. */
const limpiar = (valor: string): string =>
  valor.trim().replace(/^\[([^\]]+)\](?::\d+)?$/, '$1').replace(/^(\d+(?:\.\d+){3}):\d+$/, '$1').replace(/^::ffff:(?=\d+\.)/i, '');

const esLocal = (ip: string) => ip === '::1' || ip.startsWith('127.');

/**
 * IP de quien hace la petición. Si llega desde este mismo servidor es IIS, que agrega la
 * IP real al final de X-Forwarded-For; lo que haya antes lo pudo escribir el cliente.
 */
export function clientIp(request: PeticionConIp): string | null {
  const directa = limpiar(request.ip ?? '');
  const cabecera = request.headers['x-forwarded-for'];
  const reenviada = esLocal(directa) ? limpiar(String(cabecera ?? '').split(',').pop() ?? '') : '';
  const ip = reenviada || directa;
  return /^[0-9a-f:.%a-z]{2,45}$/i.test(ip) ? ip : null;
}

export const ClientIp = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  clientIp(context.switchToHttp().getRequest<PeticionConIp>()));
