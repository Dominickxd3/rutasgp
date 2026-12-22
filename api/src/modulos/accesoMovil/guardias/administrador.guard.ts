import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { readWebSession } from '../../../comun/autenticacion/web-session';
import { DatabaseService } from '../../../baseDatos/database.service';
import { nivelWeb } from '../servicios/acceso-web';

/**
 * Exige una sesión web de alguien que sea administrador en este momento. La clave de
 * la API no basta, y quien pierde el rol deja de pasar aunque su sesión siga abierta.
 */
@Injectable()
export class AdministradorGuard implements CanActivate {
  constructor(private readonly config: ConfigService, private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const session = readWebSession(request.headers.cookie, this.config.get<string>('auth.secret', ''));
    if (!session || (await nivelWeb(this.database, session.username, session.source === 'google')) !== 'ADMIN') {
      throw new ForbiddenException('Solo un administrador puede hacer esto.');
    }
    // Autor para la auditoría: el nombre solo puede repetirse, el usuario no
    request.headers['x-usuario'] = `${session.name} (${session.username})`;
    return true;
  }
}
