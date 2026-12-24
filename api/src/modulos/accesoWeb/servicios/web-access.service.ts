import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { LoginAttempts } from '../../../comun/autenticacion/login-attempts';
import { readWebSession, signWebSession, webSessionCookie } from '../../../comun/autenticacion/web-session';
import { AccessAuditService } from '../../accesoMovil/mobile-auth.module';
import type { WebAccessOptions, WebLoginInput, WebPoint, WebUser } from '../tipos/web-access.types';
import { WebGoogleService } from './web-google.service';
import { WebUsersService } from './web-users.service';

@Injectable()
export class WebAccessService {
  /**
   * 5 contraseñas incorrectas seguidas bloquean ese usuario 10 minutos. Se cuenta por
   * usuario y no por IP: toda la oficina sale con la misma.
   */
  private readonly attempts = new LoginAttempts(5);

  constructor(
    private readonly users: WebUsersService,
    private readonly google: WebGoogleService,
    private readonly config: ConfigService,
    private readonly auditoria: AccessAuditService,
  ) {}

  /** Valida la contraseña y devuelve el usuario con la cookie de su sesión. */
  async login(input: WebLoginInput, point: WebPoint, ip: string | null = null): Promise<{ user: WebUser; cookie: string }> {
    if (!this.secret()) {
      throw new ServiceUnavailableException('El servidor no tiene AUTH_SECRET configurado. Avisa a Sistemas.');
    }
    const wait = this.attempts.esperaRestante(input.username, null);
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60_000);
      throw new HttpException(
        `Demasiados intentos fallidos. Espera ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'} para volver a intentarlo.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.users.findByCredentials(input.username, input.password);
    if (!user) {
      this.attempts.registrarFallo(input.username, null);
      await this.auditoria.registrarIngreso('INGRESO_RECHAZADO', input.username, null, ip, 'Contraseña incorrecta o usuario sin permiso para la web', 'WEB');
      throw new UnauthorizedException('Usuario o contraseña incorrectos.');
    }
    this.attempts.registrarExito(input.username, null);
    await this.auditoria.registrarIngreso('INGRESO', user.username, null, ip, 'Con usuario y contraseña', 'WEB');
    await this.auditoria.guardarUbicacion('INGRESO', user.username, point).catch(() => false);

    return this.open(user);
  }

  /** Valida la cuenta de Google y devuelve el usuario con la cookie de su sesión. */
  async loginGoogle(idToken: string, point: WebPoint, ip: string | null = null): Promise<{ user: WebUser; cookie: string }> {
    const user = await this.google.login(idToken, undefined, ip);
    await this.auditoria.registrarIngreso('INGRESO', user.username, null, ip, 'Con Google', 'WEB');
    await this.auditoria.guardarUbicacion('INGRESO', user.username, point).catch(() => false);
    return this.open(user, 'google');
  }

  /** Lo que la pantalla de ingreso puede ofrecer. Son datos públicos, no claves. */
  options(): WebAccessOptions {
    return {
      googleClientId: this.config.get<string[]>('auth.googleClientIds', [])[0] ?? null,
      supportWhatsapp: this.config.get<string>('auth.supportWhatsapp', '') || null,
    };
  }

  /** Usuario de la cookie, o null si no hay sesión o ya no puede entrar. */
  async current(cookieHeader: unknown): Promise<WebUser | null> {
    const session = readWebSession(cookieHeader, this.secret());
    if (!session) return null;
    return (session.source === 'google' ? this.google : this.users).findActive(session.username);
  }

  /** Anota la salida; si la sesión ya había vencido no hay nada que anotar. */
  async recordLogout(cookieHeader: unknown, ip: string | null, point: WebPoint | null = null, motivo: string | null = null): Promise<void> {
    const session = readWebSession(cookieHeader, this.secret());
    if (!session) return;
    await this.auditoria.registrarIngreso('SALIDA', session.username, null, ip, 'Cerró sesión', 'WEB');
    // Un fallo al guardar el punto no debe impedir que la persona salga
    if (point) await this.auditoria.guardarUbicacion('SALIDA', session.username, point).catch(() => false);
    else if (motivo) await this.auditoria.anotarSinUbicacion('SALIDA', session.username, motivo).catch(() => false);
  }

  async saveLocation(cookieHeader: unknown, point: WebPoint): Promise<boolean> {
    const user = await this.current(cookieHeader);
    if (!user) throw new UnauthorizedException('Inicia sesión para continuar.');
    return this.auditoria.guardarUbicacion('INGRESO', user.username, point);
  }

  /** Anota por qué el último ingreso quedó sin punto. */
  async saveNoLocation(cookieHeader: unknown, motivo: string): Promise<boolean> {
    const user = await this.current(cookieHeader);
    if (!user) throw new UnauthorizedException('Inicia sesión para continuar.');
    return this.auditoria.anotarSinUbicacion('INGRESO', user.username, motivo);
  }

  /** Cookie vacía que cierra la sesión en el navegador. */
  logoutCookie(): string {
    return webSessionCookie('', 0, this.secure());
  }

  private open(user: WebUser, source?: 'google'): { user: WebUser; cookie: string } {
    const seconds = this.config.get<number>('auth.webTtlHours', 12) * 3_600;
    const token = signWebSession(
      { username: user.username, name: user.fullName, expiresAt: Date.now() + seconds * 1_000, source }, this.secret());
    return { user, cookie: webSessionCookie(token, seconds, this.secure()) };
  }

  private secret(): string {
    return this.config.get<string>('auth.secret', '');
  }

  private secure(): boolean {
    return process.env.NODE_ENV === 'production';
  }
}
