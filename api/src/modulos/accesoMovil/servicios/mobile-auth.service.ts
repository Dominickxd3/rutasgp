import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';

import type { ObtenerLlaves } from '../../../comun/autenticacion/google-id-token';
import { identidadDeGoogle } from '../../../comun/autenticacion/google-login';
import { signMobileToken, verifyMobileToken } from '../../../comun/autenticacion/mobile-token';
import { DatabaseService } from '../../../baseDatos/database.service';
import { AccessAuditService } from './access-audit.service';
import { AccessValidityService } from './access-validity.service';
import { AccountDeviceLinkService } from './account-device-link.service';
import { LoginAttempts } from '../../../comun/autenticacion/login-attempts';
import { MobileGoogleAccountsService } from './mobile-google-accounts.service';
import type {
  MobileGoogleLoginInput,
  MobileLoginInput,
  MobileLoginResult,
} from '../tipos/mobile-auth.types';

interface UserRow {
  User_Logon: string;
  User_Fullname: string | null;
  User_Email: string | null;
  User_EsAdmin: number | null;
  Rol: string | null;
}

@Injectable()
export class MobileAuthService {
  /** 3 contraseñas incorrectas seguidas bloquean 10 minutos (por celular y por usuario). */
  readonly intentos = new LoginAttempts();

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly cuentas: MobileGoogleAccountsService,
    private readonly vinculos: AccountDeviceLinkService,
    private readonly auditoria: AccessAuditService,
    private readonly vigencia: AccessValidityService,
  ) {}

  /**
   * Una cuenta, un celular: la primera vez queda vinculada al celular con el que
   * entra; desde otro se rechaza hasta que Sistemas libere el vínculo en la web.
   * Los administradores pueden entrar desde cualquier celular.
   */
  private async exigirCelularVinculado(cuenta: string, deviceId: string | null, esAdmin: boolean, ip: string | null): Promise<void> {
    if (await this.vigencia.celularRetirado(deviceId)) {
      await this.auditoria.registrarIngreso('INGRESO_RECHAZADO', cuenta, deviceId, ip, 'El celular fue retirado');
      throw new ForbiddenException('Este celular fue retirado. Comunícate con Sistemas.');
    }
    if (esAdmin) return;
    if (!deviceId) {
      throw new ForbiddenException('No se pudo identificar este celular. Actualice GP Rutas e intente de nuevo.');
    }
    const vinculo = await this.vinculos.vincular(cuenta, deviceId);
    if (vinculo && vinculo.deviceId !== deviceId) {
      await this.auditoria.registrarIngreso('INGRESO_RECHAZADO', cuenta, deviceId, ip, 'La cuenta está registrada en otro celular');
      throw new ForbiddenException(
        'Esta cuenta ya está registrada en otro celular. Para usarla aquí, pida a Sistemas que libere el celular anterior.',
      );
    }
  }

  async login(input: MobileLoginInput, ip: string | null = null): Promise<MobileLoginResult> {
    // Sin AUTH_SECRET el guard rechaza todos los tokens móviles (401): no tiene
    // sentido emitir uno que la propia API no aceptará al subir posiciones.
    if (!this.config.get<string>('auth.secret', '').trim()) {
      throw new ServiceUnavailableException(
        'El servidor no tiene AUTH_SECRET configurado; la app móvil no puede iniciar sesión. Avise al administrador.',
      );
    }
    const espera = this.intentos.esperaRestante(input.username, input.deviceId);
    if (espera > 0) {
      const minutos = Math.ceil(espera / 60_000);
      throw new HttpException(
        `Demasiados intentos fallidos. Espere ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'} para volver a intentarlo.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const pool = await this.database.pool;
    const result = await pool
      .request()
      .input('username', sql.VarChar(50), input.username)
      .input('password', sql.VarChar(50), input.password)
      .query<UserRow>(`
        SELECT TOP (1)
          User_Logon,
          User_Fullname,
          User_Email,
          User_EsAdmin,
          Rol
        FROM dbo.Tab_SYS_Usuarios
        WHERE User_Logon = @username
          AND User_PassBin = @password
          AND User_Estado = '1';
      `);

    const user = result.recordset[0];

    if (!user) {
      const restantes = this.intentos.registrarFallo(input.username, input.deviceId);
      throw new UnauthorizedException(
        restantes === 0
          ? 'Usuario o contraseña incorrectos. Por seguridad, espere 10 minutos para volver a intentarlo.'
          : `Usuario o contraseña incorrectos. Le ${restantes === 1 ? 'queda 1 intento' : `quedan ${restantes} intentos`}.`,
      );
    }

    this.intentos.registrarExito(input.username, input.deviceId);
    await this.exigirCelularVinculado(user.User_Logon, input.deviceId, Number(user.User_EsAdmin) === 1, ip);
    await this.auditoria.registrarIngreso('INGRESO', user.User_Logon, input.deviceId, ip, 'Con usuario y contraseña');
    return this.emitirSesion(user, input.deviceId);
  }

  /**
   * "Ingresar con Google": cuentas separadas de los usuarios del ERP. Google solo
   * confirma quién es la persona; la primera vez la cuenta queda PENDIENTE y solo
   * entra cuando un administrador la aprueba en la web (Celulares GPS).
   */
  async loginGoogle(input: MobileGoogleLoginInput, obtenerLlaves?: ObtenerLlaves, ip: string | null = null): Promise<MobileLoginResult> {
    const identidad = await identidadDeGoogle(this.config, input.idToken, obtenerLlaves);
    const cuenta = await this.cuentas.registrarIntento(identidad, input.deviceId, input.deviceModel ?? null, ip);
    if (cuenta.status === 'PENDIENTE') {
      throw new ForbiddenException(
        'Tu solicitud de acceso fue enviada. Espera a que Sistemas la apruebe en la web y vuelve a ingresar con Google.',
      );
    }
    if (cuenta.status !== 'APROBADA') {
      await this.auditoria.registrarIngreso('INGRESO_RECHAZADO', cuenta.email, input.deviceId, ip, 'La cuenta no tiene acceso');
      throw new ForbiddenException('Esta cuenta de Google no tiene acceso a GP Rutas. Comuníquese con Sistemas.');
    }
    await this.exigirCelularVinculado(cuenta.email, input.deviceId, cuenta.role === 'ADMIN', ip);
    await this.auditoria.registrarIngreso('INGRESO', cuenta.email, input.deviceId, ip, 'Con Google');
    // El rol se elige al aprobar la cuenta en la web (CONDUCTOR por defecto).
    return this.emitirSesion(
      {
        User_Logon: cuenta.email,
        User_Fullname: cuenta.name,
        User_Email: cuenta.email,
        User_EsAdmin: cuenta.role === 'ADMIN' ? 1 : 0,
        Rol: cuenta.role === 'ADMIN' ? 'admin' : cuenta.role === 'SUPERVISOR' ? 'supervisor' : 'conductor',
      },
      input.deviceId,
      'google',
    );
  }

  /** Administrador: cuenta de Google con rol ADMIN o usuario del ERP con User_EsAdmin = 1. */
  private async esAdmin(payload: { sub: string; src?: string }): Promise<boolean> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('cuenta', sql.VarChar(150), payload.sub.slice(0, 150))
      .input('google', sql.Bit, payload.src === 'google')
      .query<{ admin: number }>(`
        SELECT CASE WHEN @google = 1
          THEN (SELECT COUNT(*) FROM dbo.GPS_CuentasGoogleMoviles WHERE correo = @cuenta AND rol = 'ADMIN')
          ELSE (SELECT COUNT(*) FROM dbo.Tab_SYS_Usuarios WHERE User_Logon = @cuenta AND User_EsAdmin = 1)
        END AS admin;
      `);
    return Number(result.recordset[0]?.admin ?? 0) > 0;
  }

  private emitirSesion(user: UserRow, deviceId: string | null, src?: 'google'): MobileLoginResult {
    const ttlHours = this.config.get<number>('auth.tokenTtlHours', 720);
    const expiresAt = Date.now() + ttlHours * 60 * 60 * 1_000;
    const secret = this.config.get<string>('auth.secret', '');
    const token = signMobileToken(
      {
        sub: user.User_Logon,
        name: user.User_Fullname ?? user.User_Logon,
        deviceId: deviceId ?? undefined,
        exp: expiresAt,
        ...(src ? { src } : {}),
      },
      secret,
    );

    return {
      success: true,
      token,
      expiresAt: new Date(expiresAt).toISOString(),
      user: {
        username: user.User_Logon,
        fullName: user.User_Fullname ?? user.User_Logon,
        email: user.User_Email ?? '',
        role:
          user.Rol?.trim() ||
          (Number(user.User_EsAdmin ?? 0) === 1 ? 'admin' : 'tecnico'),
        isAdmin: Number(user.User_EsAdmin ?? 0) === 1,
      },
    };
  }

  /**
   * Renueva el token de un celular sin pedir contraseña, para que funcione sin
   * que nadie abra la app. Exige firma válida, que el token no haya vencido hace
   * más de AUTH_REFRESH_GRACE_DAYS, que el usuario siga activo en el ERP y que el
   * celular no esté desactivado en GPS_DispositivosMoviles.
   */
  async refresh(token: string): Promise<{ success: true; token: string; expiresAt: string }> {
    const secret = this.config.get<string>('auth.secret', '').trim();
    if (!secret) {
      throw new ServiceUnavailableException('El servidor no tiene AUTH_SECRET configurado.');
    }
    // now = 0: se valida la firma aunque el token ya haya vencido; el plazo se revisa abajo.
    const payload = verifyMobileToken(token, secret, 0);
    if (!payload) throw new UnauthorizedException('Token inválido.');
    const graceMs = this.config.get<number>('auth.refreshGraceDays', 90) * 24 * 60 * 60 * 1_000;
    if (payload.exp + graceMs < Date.now()) {
      throw new UnauthorizedException('La sesión venció hace demasiado tiempo. Inicie sesión de nuevo.');
    }

    if (payload.src === 'google' && !(await this.cuentas.estaAprobada(payload.sub))) {
      throw new UnauthorizedException('La cuenta de Google ya no está aprobada en la web.');
    }
    const pool = await this.database.pool;
    const check = await pool.request()
      .input('username', sql.VarChar(50), payload.sub.slice(0, 50))
      .input('deviceId', sql.VarChar(128), payload.deviceId ?? null)
      .input('google', sql.Bit, payload.src === 'google')
      .query<{ userActive: number; deviceBlocked: number }>(`
        SELECT
          CASE WHEN @google = 1 OR EXISTS (SELECT 1 FROM dbo.Tab_SYS_Usuarios
                            WHERE User_Logon = @username AND User_Estado = '1') THEN 1 ELSE 0 END AS userActive,
          CASE WHEN @deviceId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.GPS_DispositivosMoviles
                            WHERE device_id = @deviceId AND activo = 0) THEN 1 ELSE 0 END AS deviceBlocked;
      `);
    const row = check.recordset[0];
    if (!row || Number(row.userActive) !== 1) throw new UnauthorizedException('El usuario ya no está activo en el ERP.');
    if (Number(row.deviceBlocked) === 1) throw new UnauthorizedException('Este celular fue desactivado en la web.');
    if (payload.deviceId && !(await this.esAdmin(payload))) {
      // Las sesiones abiertas antes de este control quedan vinculadas a su celular aquí.
      const vinculo = await this.vinculos.vincular(payload.sub, payload.deviceId);
      if (vinculo && vinculo.deviceId !== payload.deviceId) {
        throw new UnauthorizedException('Esta cuenta se registró en otro celular. Inicie sesión de nuevo.');
      }
    }

    const ttlHours = this.config.get<number>('auth.tokenTtlHours', 720);
    const expiresAt = Date.now() + ttlHours * 60 * 60 * 1_000;
    return {
      success: true,
      token: signMobileToken({ sub: payload.sub, name: payload.name, deviceId: payload.deviceId, exp: expiresAt, ...(payload.src ? { src: payload.src } : {}) }, secret),
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }
}
