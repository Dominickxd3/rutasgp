import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import type { AutorCambio } from '../tipos/access-audit.types';
import { DatabaseService } from '../../../baseDatos/database.service';

export interface VinculoCuenta {
  account: string;
  deviceId: string;
  deviceModel: string | null;
  plate: string | null;
  linkedAt: string;
  lastLoginAt: string;
}

interface VinculoRow {
  cuenta: string;
  device_id: string;
  modelo: string | null;
  placa: string | null;
  vinculado_utc: Date;
  ultimo_ingreso_utc: Date;
}

const SELECT_VINCULOS = `
  SELECT l.cuenta, l.device_id, d.modelo, v.placa, l.vinculado_utc, l.ultimo_ingreso_utc
  FROM dbo.GPS_VinculoCuentaCelular l
  LEFT JOIN dbo.GPS_DispositivosMoviles d ON d.device_id = l.device_id
  LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo = d.id_vehiculo AND v.activo = 1`;

function aVinculo(r: VinculoRow): VinculoCuenta {
  return {
    account: r.cuenta,
    deviceId: r.device_id,
    deviceModel: r.modelo,
    plate: r.placa?.trim() || null,
    linkedAt: new Date(r.vinculado_utc).toISOString(),
    lastLoginAt: new Date(r.ultimo_ingreso_utc).toISOString(),
  };
}

/** Error 208 de SQL Server: la tabla aún no existe (falta 027_vinculo_cuenta_celular_e_imei.sql). */
const faltaTabla = (error: unknown) => (error as { number?: number })?.number === 208;

/**
 * Una cuenta, un celular: la primera vez que una cuenta entra en la app queda
 * vinculada a ese celular y ya no puede entrar desde otro hasta que Sistemas
 * libere el vínculo en la web.
 */
@Injectable()
export class AccountDeviceLinkService {
  private readonly logger = new Logger(AccountDeviceLinkService.name);

  /**
   * Vincula la cuenta a este celular si no tenía uno y devuelve el vínculo vigente.
   * Si devuelve otro celular, el ingreso debe rechazarse. Devuelve null si la tabla
   * todavía no se creó (el control queda desactivado hasta aplicar el script).
   */
  async vincular(cuenta: string, deviceId: string): Promise<VinculoCuenta | null> {
    const pool = await this.database.pool;
    try {
      const result = await pool.request()
        .input('cuenta', sql.VarChar(150), cuenta.trim().toLowerCase().slice(0, 150))
        .input('deviceId', sql.VarChar(128), deviceId)
        .query<VinculoRow>(`
          SET XACT_ABORT ON;
          BEGIN TRANSACTION;
          IF NOT EXISTS (SELECT 1 FROM dbo.GPS_VinculoCuentaCelular WITH (UPDLOCK, HOLDLOCK) WHERE cuenta = @cuenta)
            INSERT INTO dbo.GPS_VinculoCuentaCelular (cuenta, device_id) VALUES (@cuenta, @deviceId);
          ELSE
            UPDATE dbo.GPS_VinculoCuentaCelular SET ultimo_ingreso_utc = sysutcdatetime()
            WHERE cuenta = @cuenta AND device_id = @deviceId;
          COMMIT;
          ${SELECT_VINCULOS}
          WHERE l.cuenta = @cuenta;
        `);
      const row = result.recordset[0];
      return row ? aVinculo(row) : null;
    } catch (error) {
      if (faltaTabla(error)) {
        this.logger.warn('Falta la tabla GPS_VinculoCuentaCelular: aplique 027_vinculo_cuenta_celular_e_imei.sql. Ingreso sin vínculo.');
        return null;
      }
      throw error;
    }
  }

  /** Celular al que está vinculada la cuenta, o null si no tiene (o falta la tabla). */
  async celularDe(cuenta: string): Promise<string | null> {
    const pool = await this.database.pool;
    try {
      const result = await pool.request()
        .input('cuenta', sql.VarChar(150), cuenta.trim().toLowerCase().slice(0, 150))
        .query<{ device_id: string }>('SELECT device_id FROM dbo.GPS_VinculoCuentaCelular WHERE cuenta = @cuenta;');
      return result.recordset[0]?.device_id ?? null;
    } catch (error) {
      if (faltaTabla(error)) return null;
      throw error;
    }
  }

  async list(): Promise<VinculoCuenta[]> {
    const pool = await this.database.pool;
    try {
      const result = await pool.request().query<VinculoRow>(`${SELECT_VINCULOS} ORDER BY l.ultimo_ingreso_utc DESC;`);
      return result.recordset.map(aVinculo);
    } catch (error) {
      if (faltaTabla(error)) return [];
      throw error;
    }
  }

  /** Libera la cuenta: podrá entrar desde otro celular (y quedará vinculada a ese). */
  async liberar(cuenta: string, autor: AutorCambio): Promise<{ released: true }> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('cuenta', sql.VarChar(150), cuenta.trim().toLowerCase().slice(0, 150))
      .input('autor', sql.NVarChar(150), autor.usuario)
      .input('ip', sql.VarChar(45), autor.ip)
      .query<{ cuenta: string }>(`
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        DECLARE @libre TABLE (cuenta varchar(150), device_id varchar(128));
        DELETE FROM dbo.GPS_VinculoCuentaCelular OUTPUT deleted.cuenta, deleted.device_id INTO @libre WHERE cuenta = @cuenta;
        IF OBJECT_ID(N'dbo.GPS_AuditoriaAccesos', N'U') IS NOT NULL
          INSERT INTO dbo.GPS_AuditoriaAccesos (accion, cuenta, device_id, realizado_por, ip)
          SELECT 'LIBERADA', cuenta, device_id, @autor, @ip FROM @libre;
        COMMIT;
        SELECT cuenta FROM @libre;
      `);
    if (!result.recordset[0]) throw new NotFoundException('Esa cuenta no está vinculada a ningún celular.');
    return { released: true };
  }

  constructor(private readonly database: DatabaseService) {}
}
