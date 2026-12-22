import { Injectable, Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type { MobileTokenPayload } from '../../../comun/autenticacion/mobile-token';
import type { WebSession } from '../../../comun/autenticacion/web-session';
import { nivelWeb } from './acceso-web';

/** Tope por si el cambio se hizo desde otra copia de la API o directo en la base. */
const VIGENCIA_MS = 15_000;
const MAX_SESIONES = 2_000;

type NivelWeb = Awaited<ReturnType<typeof nivelWeb>>;

/** Dice si una sesión de la app o de la web sigue autorizada: la cuenta conserva su acceso y el celular no fue retirado. */
@Injectable()
export class AccessValidityService {
  private readonly logger = new Logger(AccessValidityService.name);
  private readonly revisadas = new Map<string, { vigente: boolean; hasta: number }>();

  private readonly web = new Map<string, { nivel: NivelWeb; hasta: number }>();

  constructor(private readonly database: DatabaseService) {}

  /** Se llama al quitar o devolver un acceso: el cambio rige desde la siguiente petición. */
  olvidar(): void {
    this.revisadas.clear();
    this.web.clear();
  }

  /** Permiso vigente de una sesión de la web; null = ya no puede entrar. */
  async nivelSesionWeb({ username, source }: Pick<WebSession, 'username' | 'source'>): Promise<NivelWeb> {
    const clave = `${source ?? ''}:${username}`;
    const previa = this.web.get(clave);
    if (previa && previa.hasta > Date.now()) return previa.nivel;
    try {
      const nivel = await nivelWeb(this.database, username, source === 'google');
      if (this.web.size >= MAX_SESIONES) this.web.clear();
      this.web.set(clave, { nivel, hasta: Date.now() + VIGENCIA_MS });
      return nivel;
    } catch (error) {
      // Sin base no se cierra la sesión de nadie, pero tampoco se deja cambiar nada
      this.logger.warn(`No se pudo comprobar una sesión de la web: ${error instanceof Error ? error.message : error}`);
      return 'CONSULTA';
    }
  }

  async sesionVigente(sesion: Pick<MobileTokenPayload, 'sub' | 'src' | 'deviceId'>): Promise<boolean> {
    const clave = JSON.stringify([sesion.src ?? '', sesion.sub, sesion.deviceId ?? '']);
    const previa = this.revisadas.get(clave);
    if (previa && previa.hasta > Date.now()) return previa.vigente;
    try {
      const pool = await this.database.pool;
      const result = await pool.request()
        .input('cuenta', sql.VarChar(150), sesion.sub.slice(0, 150))
        .input('google', sql.Bit, sesion.src === 'google')
        .input('deviceId', sql.VarChar(128), sesion.deviceId ?? null)
        .query<{ vigente: number }>(`
          SELECT CASE
            WHEN @google = 1 AND NOT EXISTS (SELECT 1 FROM dbo.GPS_CuentasGoogleMoviles WHERE correo = @cuenta AND estado = 'APROBADA') THEN 0
            WHEN @google = 0 AND NOT EXISTS (SELECT 1 FROM dbo.Tab_SYS_Usuarios WHERE User_Logon = @cuenta AND User_Estado = '1') THEN 0
            WHEN EXISTS (SELECT 1 FROM dbo.GPS_DispositivosMoviles WHERE device_id = @deviceId AND activo = 0) THEN 0
            ELSE 1 END AS vigente;
        `);
      const vigente = Number(result.recordset[0]?.vigente) === 1;
      if (this.revisadas.size >= MAX_SESIONES) this.revisadas.clear();
      this.revisadas.set(clave, { vigente, hasta: Date.now() + VIGENCIA_MS });
      return vigente;
    } catch (error) {
      // Una caída de la base no debe cerrar la sesión de todos los celulares
      this.logger.warn(`No se pudo comprobar la vigencia de una sesión: ${error instanceof Error ? error.message : error}`);
      return true;
    }
  }

  async celularRetirado(deviceId: string | null): Promise<boolean> {
    if (!deviceId) return false;
    const pool = await this.database.pool;
    const result = await pool.request().input('deviceId', sql.VarChar(128), deviceId)
      .query('SELECT TOP (1) 1 AS ok FROM dbo.GPS_DispositivosMoviles WHERE device_id = @deviceId AND activo = 0;');
    return result.recordset.length > 0;
  }
}
