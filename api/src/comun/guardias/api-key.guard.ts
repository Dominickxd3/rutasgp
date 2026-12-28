import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { createHash, timingSafeEqual } from 'node:crypto';

import { verifyMobileToken } from '../autenticacion/mobile-token';
import { readWebSession } from '../autenticacion/web-session';
import { requestPath } from '../http/request-path';
import { IS_PUBLIC_KEY } from '../decoradores/public.decorator';

interface IncomingRequest {
  headers: Record<string, string | string[] | undefined>;
  url: string;
  method?: string;
}

/**
 * Compara hashes en lugar de los strings crudos para no filtrar
 * la longitud de la clave por diferencias de tiempo.
 */
function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function readBearer(request: IncomingRequest): string | null {
  const authorization = request.headers.authorization;

  if (typeof authorization !== 'string') {
    return null;
  }

  const [scheme, token] = authorization.split(' ');

  return scheme?.toLowerCase() === 'bearer' && token?.trim()
    ? token.trim()
    : null;
}

/**
 * Protege toda la API: sesión de la web, clave compartida (integraciones) o token
 * de la app móvil (solo sus rutas).
 *
 * Si `API_KEY` está vacía el guard queda deshabilitado, para que el
 * entorno local y `npm run dev` sigan funcionando sin configuración.
 * En producción SIEMPRE debe estar definida.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.isPublic(context)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<IncomingRequest>();
    const expected = this.config.get<string>('apiKey')?.trim();
    const header = request.headers['x-api-key'];
    const provided = Array.isArray(header) ? header[0] : header;

    if (
      expected &&
      typeof provided === 'string' &&
      provided.trim().length > 0 &&
      timingSafeEqual(digest(provided.trim()), digest(expected))
    ) {
      return true;
    }

    const authSecret = this.config.get<string>('auth.secret', '');

    // La web entra con la sesión del login; el nombre para la auditoría sale de ella.
    const session = readWebSession(request.headers.cookie, authSecret);
    if (session) {
      request.headers['x-usuario'] = session.name;
      return true;
    }

    // La app móvil no lleva la API key: envía el token firmado del login.
    const bearer = readBearer(request);

    const mobileRoute = `${request.method} ${requestPath(request.url)}`;
    if ((mobileRoute === 'POST /api/mobile/positions/batch'
      || mobileRoute === 'POST /api/mobile/deliveries/batch'
      || mobileRoute === 'POST /api/mobile/deliveries/photos'
      || mobileRoute === 'POST /api/mobile/transfers/photos'
      || mobileRoute === 'POST /api/mobile/transfers/confirm'
      || mobileRoute === 'POST /api/mobile/stops/batch'
      || mobileRoute === 'GET /api/mobile/device/changes'
      || mobileRoute === 'POST /api/mobile/device/location-states'
      || mobileRoute === 'POST /api/mobile/device/diagnostics'
      || mobileRoute === 'POST /api/mobile/events/batch'
      || mobileRoute === 'POST /api/mobile/checklist/personal'
      || mobileRoute === 'POST /api/mobile/checklist/inspecciones'
      || mobileRoute === 'POST /api/mobile/checklist/fotos'
      || mobileRoute === 'GET /api/mobile/checklist/supervision'
      || mobileRoute === 'GET /api/mobile/checklist/supervision/detalle'
      || mobileRoute === 'GET /api/mobile/checklist/supervision/foto'
      || mobileRoute === 'POST /api/mobile/checklist/supervision/conformidad'
      || mobileRoute === 'GET /api/mobile/device/config')
      && bearer && authSecret && verifyMobileToken(bearer, authSecret)) {
      return true;
    }

    if (!expected) {
      return true;
    }

    throw new UnauthorizedException(
      'Inicia sesión para continuar.',
    );
  }

  private isPublic(context: ExecutionContext): boolean {
    return Boolean(
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
        context.getHandler(),
        context.getClass(),
      ]),
    );
  }
}
