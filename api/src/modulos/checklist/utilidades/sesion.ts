import { UnauthorizedException } from '@nestjs/common';

import { verifyMobileToken } from '../../../comun/autenticacion/mobile-token';

export interface SesionCelular { deviceId: string; sub: string; name: string; src?: 'google' }

export function sesionCelular(authorization: string | undefined, secret: string): SesionCelular {
  const [scheme, token] = (authorization ?? '').split(' ');
  const session = scheme?.toLowerCase() === 'bearer' && token && secret
    ? verifyMobileToken(token.trim(), secret) : null;
  if (!session?.deviceId) throw new UnauthorizedException('Se requiere una sesión vinculada al celular.');
  return { deviceId: session.deviceId, sub: session.sub, name: session.name || session.sub, src: session.src };
}
