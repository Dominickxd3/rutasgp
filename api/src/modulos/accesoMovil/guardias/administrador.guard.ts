import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';

import { readWebSession } from '../../../comun/autenticacion/web-session';
import { DatabaseService } from '../../../baseDatos/database.service';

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
    if (!session || !(await this.esAdministrador(session.username, session.source === 'google'))) {
      throw new ForbiddenException('Solo un administrador puede hacer esto.');
    }
    // Autor para la auditoría: el nombre solo puede repetirse, el usuario no
    request.headers['x-usuario'] = `${session.name} (${session.username})`;
    return true;
  }

  private async esAdministrador(usuario: string, google: boolean): Promise<boolean> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('usuario', sql.VarChar(150), usuario)
      .query<{ ok: number }>(google
        ? `SELECT TOP (1) 1 AS ok FROM dbo.GPS_CuentasGoogleMoviles WHERE correo = @usuario AND estado = 'APROBADA' AND rol = 'ADMIN';`
        : `SELECT TOP (1) 1 AS ok FROM dbo.Tab_SYS_Usuarios WHERE User_Logon = @usuario AND User_Estado = '1' AND User_EsAdmin = 1;`);
    return result.recordset.length > 0;
  }
}
