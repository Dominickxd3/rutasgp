import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

import { GoogleTokenError, type GoogleIdentity, type ObtenerLlaves, verificarIdTokenGoogle } from './google-id-token';

/**
 * Persona que confirma Google para «Ingresar con Google» (app móvil y web): token
 * emitido para nuestra aplicación, correo verificado y, si se configuró, dominio permitido.
 */
export async function identidadDeGoogle(
  config: ConfigService,
  idToken: string,
  obtenerLlaves?: ObtenerLlaves,
): Promise<GoogleIdentity> {
  if (!config.get<string>('auth.secret', '').trim()) {
    throw new ServiceUnavailableException('El servidor no tiene AUTH_SECRET configurado. Avise al administrador.');
  }
  const clientIds = config.get<string[]>('auth.googleClientIds', []);
  if (clientIds.length === 0) {
    throw new ServiceUnavailableException('El acceso con Google no está configurado en el servidor (GOOGLE_CLIENT_IDS).');
  }

  let identidad: GoogleIdentity;
  try {
    identidad = await verificarIdTokenGoogle(idToken, clientIds, obtenerLlaves);
  } catch (error) {
    if (error instanceof GoogleTokenError) throw new UnauthorizedException(error.message);
    throw new ServiceUnavailableException('No se pudo validar la cuenta con Google. Intente de nuevo.');
  }
  if (!identidad.emailVerified) {
    throw new ForbiddenException('El correo de esta cuenta de Google no está verificado.');
  }
  const dominios = config.get<string[]>('auth.googleAllowedDomains', []);
  if (dominios.length > 0 && !dominios.includes(identidad.hostedDomain ?? '')) {
    throw new ForbiddenException('Use su cuenta de Google corporativa.');
  }
  return identidad;
}
