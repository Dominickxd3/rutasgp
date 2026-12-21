import { Injectable, Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { LocationSchemaService } from './location-schema.service';

export type AuditAction = 'CREAR' | 'MODIFICAR' | 'ACTIVAR' | 'DESACTIVAR' | 'IMPORTAR';

export interface AuditEntry {
  action: AuditAction;
  user: string | null;
  date: string;
  before: unknown;
  after: unknown;
}

/** Registro de cambios de ubicaciones (solo inserción). Sin el script 029 no hace nada. */
@Injectable()
export class LocationAuditService {
  private readonly logger = new Logger(LocationAuditService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly schema: LocationSchemaService,
  ) {}

  /** Un fallo al auditar no debe impedir el cambio: se avisa en el registro. */
  async record(id: string, action: AuditAction, user: string | null, before: unknown, after: unknown,
    transaction?: sql.Transaction): Promise<void> {
    if (!(await this.schema.get()).audit) return;
    try {
      const request = transaction ? new sql.Request(transaction) : (await this.database.pool).request();
      await request
        .input('id', sql.VarChar(64), id)
        .input('accion', sql.VarChar(12), action)
        .input('usuario', sql.NVarChar(80), user)
        .input('antes', sql.NVarChar(sql.MAX), before === null ? null : JSON.stringify(before))
        .input('despues', sql.NVarChar(sql.MAX), after === null ? null : JSON.stringify(after))
        .query(`INSERT INTO dbo.GPS_GeocercasAuditoria (id_geocerca, accion, usuario, antes_json, despues_json)
                VALUES (@id, @accion, @usuario, @antes, @despues);`);
    } catch (error) {
      if (transaction) throw error;
      this.logger.warn(`No se registró la auditoría de ${id}: ${error instanceof Error ? error.message : error}`);
    }
  }

  async list(id: string): Promise<{ available: boolean; entries: AuditEntry[] }> {
    if (!(await this.schema.get()).audit) return { available: false, entries: [] };
    const pool = await this.database.pool;
    const rows = (await pool.request().input('id', sql.VarChar(64), id).query<{
      accion: AuditAction; usuario: string | null; fecha_utc: Date; antes_json: string | null; despues_json: string | null;
    }>(`SELECT TOP (50) accion, usuario, fecha_utc, antes_json, despues_json
        FROM dbo.GPS_GeocercasAuditoria WHERE id_geocerca = @id ORDER BY fecha_utc DESC, id_auditoria DESC;`)).recordset;
    const parse = (value: string | null) => {
      try { return value === null ? null : JSON.parse(value) as unknown; } catch { return null; }
    };
    return {
      available: true,
      entries: rows.map((row) => ({ action: row.accion, user: row.usuario, date: new Date(row.fecha_utc).toISOString(),
        before: parse(row.antes_json), after: parse(row.despues_json) })),
    };
  }
}
