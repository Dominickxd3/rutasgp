import { Injectable } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type { WebUser } from '../tipos/web-access.types';

interface UserRow {
  User_Logon: string;
  User_Fullname: string | null;
  User_Email: string | null;
}

/**
 * Usuarios de la web: los mismos del ERP que ya usa la app móvil (solo lectura).
 * Entran los administradores activos; un conductor no tiene por qué ver toda la flota.
 */
const SELECT_WEB_USER = `
  SELECT TOP (1) User_Logon, User_Fullname, User_Email
  FROM dbo.Tab_SYS_Usuarios
  WHERE User_Logon = @username
    AND User_Estado = '1'
    AND User_EsAdmin = 1`;

@Injectable()
export class WebUsersService {
  constructor(private readonly database: DatabaseService) {}

  /** El usuario si la contraseña es correcta y puede entrar a la web; si no, null. */
  async findByCredentials(username: string, password: string): Promise<WebUser | null> {
    const request = await this.request(username);
    request.input('password', sql.VarChar(50), password);
    const result = await request.query<UserRow>(`${SELECT_WEB_USER} AND User_PassBin = @password;`);
    return toWebUser(result.recordset[0]);
  }

  /** El usuario si todavía puede entrar (se revisa cada vez que abre la web). */
  async findActive(username: string): Promise<WebUser | null> {
    const result = await (await this.request(username)).query<UserRow>(`${SELECT_WEB_USER};`);
    return toWebUser(result.recordset[0]);
  }

  private async request(username: string) {
    return (await this.database.pool).request().input('username', sql.VarChar(50), username);
  }
}

function toWebUser(row: UserRow | undefined): WebUser | null {
  if (!row) return null;
  return {
    username: row.User_Logon.trim(),
    fullName: row.User_Fullname?.trim() || row.User_Logon.trim(),
    email: row.User_Email?.trim() ?? '',
    role: 'Administrador',
    canEdit: true,
  };
}
