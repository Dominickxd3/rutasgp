import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import { verifyMobileToken } from '../../../comun/autenticacion/mobile-token';
import { readWebSession } from '../../../comun/autenticacion/web-session';
import { PARA_CONSULTA_KEY } from '../../../comun/decoradores/para-consulta.decorator';
import { IS_PUBLIC_KEY } from '../../../comun/decoradores/public.decorator';
import { AccessValidityService } from '../servicios/access-validity.service';

/**
 * Corta la app y la web en cuanto se quita el acceso a la cuenta o se retira el celular,
 * sin esperar a que venza la sesión. Responde 401 porque con eso ambas la cierran.
 * También impide que quien entra a la web con «Solo consulta» cambie algo.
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
    const { method, headers } = context.switchToHttp().getRequest<{ method: string; headers: { authorization?: string; cookie?: string } }>();
    const secreto = this.config.get<string>('auth.secret', '');
    const web = readWebSession(headers.cookie, secreto);
    if (web) {
      const nivel = await this.vigencia.nivelSesionWeb(web);
      if (!nivel) throw new UnauthorizedException('Tu acceso a la web fue retirado. Comunícate con Sistemas.');
      if (nivel === 'CONSULTA' && method !== 'GET' && method !== 'HEAD'
        && !this.reflector.getAllAndOverride<boolean>(PARA_CONSULTA_KEY, [context.getHandler(), context.getClass()])) {
        throw new ForbiddenException('Tu acceso es de solo consulta: no puedes hacer cambios.');
      }
      return true;
    }
    const { authorization } = headers;
    const token = /^bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
    const sesion = token ? verifyMobileToken(token, secreto) : null;
    if (sesion && !(await this.vigencia.sesionVigente(sesion))) {
      throw new UnauthorizedException('Tu acceso fue retirado. Comunícate con Sistemas.');
    }
    return true;
  }
}
