import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { ObtenerLlaves } from '../../../comun/autenticacion/google-id-token';
import { identidadDeGoogle } from '../../../comun/autenticacion/google-login';
import { type CuentaGoogle, MobileGoogleAccountsService } from '../../accesoMovil/mobile-auth.module';
import type { WebUser } from '../tipos/web-access.types';

/**
 * «Ingresar con Google» en la web: las mismas cuentas que un administrador aprueba en
 * Accesos a la app. Como con los usuarios del ERP, solo entran los administradores.
 */
@Injectable()
export class WebGoogleService {
  constructor(
    private readonly accounts: MobileGoogleAccountsService,
    private readonly config: ConfigService,
  ) {}

  async login(idToken: string, keys?: ObtenerLlaves, ip: string | null = null): Promise<WebUser> {
    const identity = await identidadDeGoogle(this.config, idToken, keys);
    // Una cuenta nueva queda pendiente de aprobación; una conocida solo se lee.
    const account = await this.accounts.buscarPorSub(identity.subject)
      ?? await this.accounts.registrarIntento(identity, null, null, ip);

    if (account.status === 'PENDIENTE') {
      throw new ForbiddenException(
        'Tu solicitud de acceso fue enviada. Cuando un administrador la apruebe, vuelve a ingresar con Google.');
    }
    if (account.status !== 'APROBADA') {
      throw new ForbiddenException('Esta cuenta de Google no tiene acceso. Comunícate con Sistemas.');
    }
    if (account.role !== 'ADMIN') {
      throw new ForbiddenException('Tu cuenta es para la app del celular. La web es solo para administradores.');
    }
    return toWebUser(account);
  }

  /** El usuario si su cuenta sigue aprobada como administrador. */
  async findActive(email: string): Promise<WebUser | null> {
    const account = await this.accounts.buscarAdministrador(email);
    return account ? toWebUser(account) : null;
  }
}

function toWebUser(account: CuentaGoogle): WebUser {
  return { username: account.email, fullName: account.name?.trim() || account.email, email: account.email, role: 'Administrador' };
}
