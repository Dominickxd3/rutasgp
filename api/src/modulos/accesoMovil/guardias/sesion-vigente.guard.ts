import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import { verifyMobileToken } from '../../../comun/autenticacion/mobile-token';
import { IS_PUBLIC_KEY } from '../../../comun/decoradores/public.decorator';
import { AccessValidityService } from '../servicios/access-validity.service';

/**
 * Corta la app en cuanto se quita el acceso a la cuenta o se retira el celular, sin
 * esperar a que venza el token. Responde 401 porque con eso la app cierra su sesión.
 */
@Injectable()
export class SesionVigenteGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
    private readonly vigencia: AccessValidityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // El login y la renovación hacen su propia comprobación
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()])) return true;
    const { authorization } = context.switchToHttp().getRequest<{ headers: { authorization?: string } }>().headers;
    const token = /^bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
    const sesion = token ? verifyMobileToken(token, this.config.get<string>('auth.secret', '')) : null;
    if (sesion && !(await this.vigencia.sesionVigente(sesion))) {
      throw new UnauthorizedException('Tu acceso fue retirado. Comunícate con Sistemas.');
    }
    return true;
  }
}
