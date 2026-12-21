import { UnauthorizedException } from '@nestjs/common';

import { verifyMobileToken } from '../../../comun/autenticacion/mobile-token';

export function sesionCelular(authorization: string | undefined, secret: string): { deviceId: string; sub: string } {
  const [scheme, token] = (authorization ?? '').split(' ');
  const session = scheme?.toLowerCase() === 'bearer' && token && secret
    ? verifyMobileToken(token.trim(), secret) : null;
  if (!session?.deviceId) throw new UnauthorizedException('Se requiere una sesión vinculada al celular.');
  return { deviceId: session.deviceId, sub: session.sub };
}
