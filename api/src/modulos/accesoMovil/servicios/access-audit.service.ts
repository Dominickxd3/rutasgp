import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type { AccionAcceso, AuditoriaAccesos, EventoAcceso } from '../tipos/access-audit.types';
import { hayColumnasWeb, type OrigenAcceso } from './acceso-web';

interface EventoRow {
  id: number | string;
  fecha: Date;
  accion: AccionAcceso;
  cuenta: string | null;
  nombre: string | null;
  device_id: string | null;
  modelo: string | null;
  rol: string | null;
  detalle: string | null;
  autor: string | null;
  ip: string | null;
  origen?: OrigenAcceso | null;
}

const PAGINA = 100;

const DE_LA_PERSONA: readonly AccionAcceso[] = ['SOLICITUD', 'INGRESO', 'INGRESO_RECHAZADO'];

const columnas = (conOrigen: boolean) => `a.id_auditoria AS id, a.fecha_utc AS fecha, a.accion, a.cuenta, c.nombre,
                 a.device_id, d.modelo, a.rol, a.detalle, a.realizado_por AS autor, a.ip${conOrigen ? ', a.origen' : ''}`;
const ORIGEN = `dbo.GPS_AuditoriaAccesos a
          OUTER APPLY (SELECT TOP (1) nombre FROM dbo.GPS_CuentasGoogleMoviles WHERE correo = a.cuenta) c
          LEFT JOIN dbo.GPS_DispositivosMoviles d ON d.device_id = a.device_id`;

/** Error 208 de SQL Server: la tabla aún no existe (falta 033_auditoria_accesos.sql). */
const faltaTabla = (error: unknown) => (error as { number?: number })?.number === 208;

const aEvento = (r: EventoRow): EventoAcceso => ({
  id: Number(r.id),
  at: new Date(r.fecha).toISOString(),
  action: r.accion,
  account: r.cuenta,
  name: r.nombre,
  // Antes de guardarse el origen solo se anotaban los ingresos de la app
  origin: DE_LA_PERSONA.includes(r.accion) ? r.origen ?? (r.device_id ? 'APP' : null) : null,
  deviceId: r.device_id,
  deviceModel: r.modelo,
  role: r.rol,
  detail: r.detalle,
  by: r.autor?.trim() || null,
  ip: r.ip,
});

/** Historial de accesos a la app y a la web. Solo agrega filas: nunca las cambia ni las borra. */
@Injectable()
export class AccessAuditService {
  private readonly logger = new Logger(AccessAuditService.name);

  constructor(private readonly database: DatabaseService) {}

  /** Anota un ingreso. Si falla, la persona entra igual: el registro no debe dejar a nadie fuera. */
  async registrarIngreso(accion: 'INGRESO' | 'INGRESO_RECHAZADO', cuenta: string, deviceId: string | null, ip: string | null, detalle: string, origen: OrigenAcceso = 'APP'): Promise<void> {
    try {
      const conOrigen = await hayColumnasWeb(this.database);
      const pool = await this.database.pool;
      await pool.request()
        .input('accion', sql.VarChar(20), accion)
        .input('cuenta', sql.VarChar(150), cuenta.slice(0, 150))
        .input('deviceId', sql.VarChar(128), deviceId)
        .input('detalle', sql.NVarChar(300), detalle)
        .input('ip', sql.VarChar(45), ip)
        .input('origen', sql.VarChar(4), origen)
        .query(`INSERT INTO dbo.GPS_AuditoriaAccesos (accion, cuenta, device_id, detalle, ip${conOrigen ? ', origen' : ''})
                VALUES (@accion, @cuenta, @deviceId, @detalle, @ip${conOrigen ? ', @origen' : ''});`);
    } catch (error) {
      if (!faltaTabla(error)) this.logger.error(`No se pudo auditar el ingreso: ${error instanceof Error ? error.message : error}`);
    }
  }

  async list(before: number | null): Promise<AuditoriaAccesos> {
    const pool = await this.database.pool;
    const conOrigen = await hayColumnasWeb(this.database);
    try {
      const result = await pool.request()
        .input('before', sql.BigInt, before)
        .query<EventoRow & { total: number }>(`
          SELECT TOP (${PAGINA + 1}) ${columnas(conOrigen)},
                 (SELECT COUNT(*) FROM dbo.GPS_AuditoriaAccesos) AS total
          FROM ${ORIGEN}
          WHERE @before IS NULL OR a.id_auditoria < @before
          ORDER BY a.id_auditoria DESC;
        `);
      const events = result.recordset.slice(0, PAGINA).map(aEvento);
      return { recording: true, events, total: Number(result.recordset[0]?.total ?? 0), nextBefore: result.recordset.length > PAGINA ? events[events.length - 1]!.id : null };
    } catch (error) {
      if (!faltaTabla(error)) throw error;
      const events = await this.desdeCuentas();
      return { recording: false, events, total: events.length, nextBefore: null };
    }
  }

  /** Movimientos de la misma cuenta que el indicado (o del mismo celular, si no tiene cuenta), el más reciente primero. */
  async history(id: number): Promise<EventoAcceso[]> {
    const pool = await this.database.pool;
    const conOrigen = await hayColumnasWeb(this.database);
    let events: EventoAcceso[];
    try {
      const result = await pool.request().input('id', sql.BigInt, id).query<EventoRow>(`
        SELECT TOP (50) ${columnas(conOrigen)}
        FROM ${ORIGEN}
        INNER JOIN dbo.GPS_AuditoriaAccesos e ON e.id_auditoria = @id
          AND (a.cuenta = e.cuenta OR (e.cuenta IS NULL AND a.device_id = e.device_id))
        ORDER BY a.id_auditoria DESC;
      `);
      events = result.recordset.map(aEvento);
    } catch (error) {
      if (!faltaTabla(error)) throw error;
      const all = await this.desdeCuentas();
      const account = all.find((event) => event.id === id)?.account;
      events = all.filter((event) => event.account === account);
    }
    if (!events.length) throw new NotFoundException('Ese movimiento no existe.');
    return events;
  }

  /** Sin la tabla: lo que ya guarda cada cuenta (cuándo pidió acceso y la última decisión). */
  private async desdeCuentas(): Promise<EventoAcceso[]> {
    const pool = await this.database.pool;
    const result = await pool.request().query<EventoRow>(`
      SELECT TOP (500) ROW_NUMBER() OVER (ORDER BY h.fecha) AS id, h.fecha, h.accion, h.correo AS cuenta, h.nombre,
             h.device_id, COALESCE(d.modelo, h.modelo) AS modelo, h.rol, CAST(NULL AS nvarchar(300)) AS detalle, h.autor, CAST(NULL AS varchar(45)) AS ip
      FROM (
        SELECT solicitado_utc AS fecha, 'SOLICITUD' AS accion, correo, nombre, device_id, modelo,
               CAST(NULL AS varchar(12)) AS rol, CAST(NULL AS varchar(50)) AS autor
        FROM dbo.GPS_CuentasGoogleMoviles
        UNION ALL
        SELECT revisado_utc, estado, correo, nombre, device_id, modelo, rol, revisado_por
        FROM dbo.GPS_CuentasGoogleMoviles WHERE revisado_utc IS NOT NULL
      ) h
      LEFT JOIN dbo.GPS_DispositivosMoviles d ON d.device_id = h.device_id
      ORDER BY h.fecha DESC;
    `);
    return result.recordset.map(aEvento);
  }
}
