import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type { AccionAcceso, AuditoriaAccesos, EventoAcceso, UbicacionAcceso } from '../tipos/access-audit.types';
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
  latitud?: number | null;
  longitud?: number | null;
  precision_m?: number | null;
  gps_latitud?: number | null;
  gps_longitud?: number | null;
  gps_fecha?: Date | null;
}

const PAGINA = 100;
/** Separa, en el detalle, el motivo por el que un evento no tiene punto. */
const SIN_UBICACION = ' · Sin ubicación: ';

const DE_LA_PERSONA: readonly AccionAcceso[] = ['SOLICITUD', 'INGRESO', 'INGRESO_RECHAZADO', 'SALIDA'];

const columnas = (conOrigen: boolean, conPunto: boolean) => `a.id_auditoria AS id, a.fecha_utc AS fecha, a.accion, a.cuenta, c.nombre,
                 a.device_id, d.modelo, a.rol, a.detalle, a.realizado_por AS autor, a.ip${conOrigen ? ', a.origen' : ''}${conPunto ? ', a.latitud, a.longitud, a.precision_m' : ''},
                 g.latitud AS gps_latitud, g.longitud AS gps_longitud, g.fecha_gps_utc AS gps_fecha`;
const ORIGEN = `dbo.GPS_AuditoriaAccesos a
          OUTER APPLY (SELECT TOP (1) nombre FROM dbo.GPS_CuentasGoogleMoviles WHERE correo = a.cuenta) c
          LEFT JOIN dbo.GPS_DispositivosMoviles d ON d.device_id = a.device_id
          -- Dónde estaba el celular al entrar a la app: su posición GPS más cercana, a no más de 10 minutos
          OUTER APPLY (SELECT TOP (1) p.latitud, p.longitud, p.fecha_gps_utc
            FROM dbo.Vehiculos v INNER JOIN dbo.GPS_Posiciones p ON p.id_vehiculo = v.id_vehiculo
            WHERE a.accion IN ('SOLICITUD', 'INGRESO', 'INGRESO_RECHAZADO') AND LEN(a.device_id) >= 8
              AND v.placa = 'CEL-' + UPPER(LEFT(a.device_id, 8))
              AND p.fecha_gps_utc BETWEEN DATEADD(minute, -10, a.fecha_utc) AND DATEADD(minute, 10, a.fecha_utc)
            ORDER BY ABS(DATEDIFF(second, a.fecha_utc, p.fecha_gps_utc))) g`;

/** Error 208 de SQL Server: la tabla aún no existe (falta 033_auditoria_accesos.sql). */
const faltaTabla = (error: unknown) => (error as { number?: number })?.number === 208;

function aUbicacion(r: EventoRow): UbicacionAcceso | null {
  if (r.latitud != null && r.longitud != null) {
    return { latitude: Number(r.latitud), longitude: Number(r.longitud), accuracyM: r.precision_m ?? null, source: 'NAVEGADOR', at: new Date(r.fecha).toISOString() };
  }
  if (r.gps_latitud == null || r.gps_longitud == null || !r.gps_fecha) return null;
  return { latitude: Number(r.gps_latitud), longitude: Number(r.gps_longitud), accuracyM: null, source: 'GPS_CELULAR', at: new Date(r.gps_fecha).toISOString() };
}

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
  location: aUbicacion(r),
});

/** Historial de accesos a la app y a la web. Solo agrega filas y completa el punto de un ingreso o salida recién hechos: no cambia lo ya escrito ni borra. */
@Injectable()
export class AccessAuditService {
  private readonly logger = new Logger(AccessAuditService.name);

  private conPunto = false;

  constructor(private readonly database: DatabaseService) {}

  /** Si ya se aplicó 039_ubicacion_accesos.sql. */
  private async hayPunto(): Promise<boolean> {
    if (!this.conPunto) {
      const result = await (await this.database.pool).request()
        .query<{ listo: number }>("SELECT CASE WHEN COL_LENGTH('dbo.GPS_AuditoriaAccesos', 'latitud') IS NULL THEN 0 ELSE 1 END AS listo;");
      this.conPunto = Number(result.recordset[0]?.listo) === 1;
    }
    return this.conPunto;
  }

  /**
   * Anota que alguien dejó la web o volvió a ella, solo si lo último anotado era lo contrario: así un
   * reinicio del servidor o una segunda pestaña no repiten eventos. Devuelve si lo anotó.
   */
  async registrarPresencia(accion: 'INGRESO' | 'SALIDA', cuenta: string, ip: string | null, detalle: string, haceSegundos: number): Promise<boolean> {
    try {
      if (!(await hayColumnasWeb(this.database))) return false;
      const result = await (await this.database.pool).request()
        .input('accion', sql.VarChar(20), accion)
        .input('anterior', sql.VarChar(20), accion === 'INGRESO' ? 'SALIDA' : 'INGRESO')
        .input('cuenta', sql.VarChar(150), cuenta.slice(0, 150))
        .input('detalle', sql.NVarChar(300), detalle)
        .input('ip', sql.VarChar(45), ip)
        .input('hace', sql.Int, haceSegundos)
        .query(`INSERT INTO dbo.GPS_AuditoriaAccesos (fecha_utc, accion, cuenta, detalle, ip, origen)
                SELECT DATEADD(second, -@hace, sysutcdatetime()), @accion, @cuenta, @detalle, @ip, 'WEB'
                FROM (SELECT TOP (1) accion FROM dbo.GPS_AuditoriaAccesos
                      WHERE cuenta = @cuenta AND origen = 'WEB' AND accion IN ('INGRESO', 'SALIDA')
                      ORDER BY id_auditoria DESC) ultimo
                WHERE ultimo.accion = @anterior;`);
      return (result.rowsAffected[0] ?? 0) > 0;
    } catch (error) {
      if (!faltaTabla(error)) this.logger.error(`No se pudo auditar la presencia: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }

  /** Completa el punto del último ingreso o salida de la web, solo si es reciente y aún no lo tiene. */
  async guardarUbicacion(accion: 'INGRESO' | 'SALIDA', cuenta: string, punto: { latitude: number; longitude: number; accuracyM: number | null }): Promise<boolean> {
    if (!(await hayColumnasWeb(this.database)) || !(await this.hayPunto())) return false;
    const result = await (await this.database.pool).request()
      .input('accion', sql.VarChar(20), accion)
      .input('cuenta', sql.VarChar(150), cuenta.slice(0, 150))
      .input('latitud', sql.Decimal(9, 6), punto.latitude)
      .input('longitud', sql.Decimal(9, 6), punto.longitude)
      .input('precision', sql.Int, punto.accuracyM)
      .input('marca', sql.NVarChar(30), SIN_UBICACION)
      .query(`UPDATE dbo.GPS_AuditoriaAccesos SET latitud = @latitud, longitud = @longitud, precision_m = @precision,
                detalle = CASE WHEN CHARINDEX(@marca, detalle) > 0 THEN LEFT(detalle, CHARINDEX(@marca, detalle) - 1) ELSE detalle END
              WHERE id_auditoria = (SELECT TOP (1) id_auditoria FROM dbo.GPS_AuditoriaAccesos
                                    WHERE cuenta = @cuenta AND origen = 'WEB' AND accion = @accion ORDER BY id_auditoria DESC)
                AND latitud IS NULL AND fecha_utc > DATEADD(minute, -10, sysutcdatetime());`);
    return (result.rowsAffected[0] ?? 0) > 0;
  }

  /** Deja escrito por qué el último ingreso o salida de la web no tiene punto. Si luego llega el punto, se borra. */
  async anotarSinUbicacion(accion: 'INGRESO' | 'SALIDA', cuenta: string, motivo: string): Promise<boolean> {
    if (!(await hayColumnasWeb(this.database)) || !(await this.hayPunto())) return false;
    const result = await (await this.database.pool).request()
      .input('accion', sql.VarChar(20), accion)
      .input('cuenta', sql.VarChar(150), cuenta.slice(0, 150))
      .input('marca', sql.NVarChar(30), SIN_UBICACION)
      .input('motivo', sql.NVarChar(150), motivo)
      .query(`UPDATE dbo.GPS_AuditoriaAccesos SET detalle = LEFT(ISNULL(detalle, N'') + @marca + @motivo, 300)
              WHERE id_auditoria = (SELECT TOP (1) id_auditoria FROM dbo.GPS_AuditoriaAccesos
                                    WHERE cuenta = @cuenta AND origen = 'WEB' AND accion = @accion ORDER BY id_auditoria DESC)
                AND latitud IS NULL AND CHARINDEX(@marca, ISNULL(detalle, N'')) = 0
                AND fecha_utc > DATEADD(minute, -10, sysutcdatetime());`);
    return (result.rowsAffected[0] ?? 0) > 0;
  }

  /** Anota un ingreso o una salida. Si falla, la persona entra igual: el registro no debe dejar a nadie fuera. */
  async registrarIngreso(accion: 'INGRESO' | 'INGRESO_RECHAZADO' | 'SALIDA', cuenta: string, deviceId: string | null, ip: string | null, detalle: string, origen: OrigenAcceso = 'APP'): Promise<void> {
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
    const conPunto = await this.hayPunto();
    try {
      const result = await pool.request()
        .input('before', sql.BigInt, before)
        .query<EventoRow & { total: number }>(`
          SELECT TOP (${PAGINA + 1}) ${columnas(conOrigen, conPunto)},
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
        SELECT TOP (50) ${columnas(conOrigen, await this.hayPunto())}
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
