import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { ObtenerLlaves } from '../../../comun/autenticacion/google-id-token';
import { identidadDeGoogle } from '../../../comun/autenticacion/google-login';
import { AccessAuditService, type CuentaGoogle, MobileGoogleAccountsService } from '../../accesoMovil/mobile-auth.module';
import type { WebUser } from '../tipos/web-access.types';

/**
 * «Ingresar con Google» en la web: las mismas cuentas que un administrador aprueba en
 * Gestión de accesos. Entran las que tienen permiso para la web, aparte de su rol en la app.
 */
@Injectable()
export class WebGoogleService {
  constructor(
    private readonly accounts: MobileGoogleAccountsService,
    private readonly config: ConfigService,
    private readonly auditoria: AccessAuditService,
  ) {}

  async login(idToken: string, keys?: ObtenerLlaves, ip: string | null = null): Promise<WebUser> {
    const identity = await identidadDeGoogle(this.config, idToken, keys);
    // Una cuenta nueva queda pendiente de aprobación; una conocida solo se lee.
    const known = await this.accounts.buscarPorSub(identity.subject);
    const account = known ?? await this.accounts.registrarIntento(identity, null, null, ip, 'WEB');
    const reject = async (reason: string, message: string): Promise<never> => {
      // La primera vez ya quedó anotada como solicitud
      if (known) await this.auditoria.registrarIngreso('INGRESO_RECHAZADO', account.email, null, ip, reason, 'WEB');
      throw new ForbiddenException(message);
    };

    if (account.status === 'PENDIENTE') {
      return reject('La solicitud sigue por aprobar',
        'Tu solicitud de acceso fue enviada. Cuando un administrador la apruebe, vuelve a ingresar con Google.');
    }
    if (account.status !== 'APROBADA') {
      return reject('La persona está bloqueada', 'Esta cuenta de Google no tiene acceso. Comunícate con Sistemas.');
    }
    if (account.webAccess === 'NO') {
      return reject('Sin permiso para la web', 'Tu cuenta es para la app del celular y no tiene permiso para la web. Pídelo a un administrador.');
    }
    return toWebUser(account);
  }

  /** El usuario si su cuenta sigue aprobada y con permiso para la web. */
  async findActive(email: string): Promise<WebUser | null> {
    const account = await this.accounts.buscarConAccesoWeb(email);
    return account ? toWebUser(account) : null;
  }
}

function toWebUser(account: CuentaGoogle): WebUser {
  const canEdit = account.webAccess === 'ADMIN';
  return {
    username: account.email, fullName: account.name?.trim() || account.email, email: account.email,
    role: canEdit ? 'Administrador' : 'Solo consulta', canEdit,
  };
}
