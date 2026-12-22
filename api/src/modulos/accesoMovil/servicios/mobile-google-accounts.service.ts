import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import type { GoogleIdentity } from '../../../comun/autenticacion/google-id-token';
import type { AutorCambio } from '../tipos/access-audit.types';
import { ACCESOS_WEB, accesoWebSql, hayColumnasWeb, type AccesoWeb, type OrigenAcceso } from './acceso-web';
import { AccessValidityService } from './access-validity.service';
import { DatabaseService } from '../../../baseDatos/database.service';

export type EstadoCuentaGoogle = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
const ESTADOS: readonly EstadoCuentaGoogle[] = ['PENDIENTE', 'APROBADA', 'RECHAZADA'];
export type RolCuentaGoogle = 'CONDUCTOR' | 'SUPERVISOR' | 'ADMIN';
const ROLES: readonly RolCuentaGoogle[] = ['CONDUCTOR', 'SUPERVISOR', 'ADMIN'];

export interface CuentaGoogle {
  id: number;
  email: string;
  name: string | null;
  status: EstadoCuentaGoogle;
  role: RolCuentaGoogle;
  webAccess: AccesoWeb;
  /** Desde dónde pidió entrar; null = no consta. */
  origin: OrigenAcceso | null;
  deviceId: string | null;
  deviceModel: string | null;
  plate: string | null;
  /** false = el celular fue retirado y no puede usar la app. */
  deviceActive: boolean;
  requestedAt: string;
  lastAttemptAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

interface CuentaRow {
  id_cuenta: number;
  correo: string;
  nombre: string | null;
  estado: EstadoCuentaGoogle;
  rol: string | null;
  acceso_web: AccesoWeb;
  origen: OrigenAcceso | null;
  device_id: string | null;
  modelo: string | null;
  placa: string | null;
  celular_activo: boolean | null;
  solicitado_utc: Date;
  ultimo_intento_utc: Date;
  revisado_utc: Date | null;
  revisado_por: string | null;
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

function aCuenta(r: CuentaRow): CuentaGoogle {
  return {
    id: Number(r.id_cuenta),
    email: r.correo,
    name: r.nombre,
    status: r.estado,
    role: ROLES.includes(r.rol as RolCuentaGoogle) ? (r.rol as RolCuentaGoogle) : 'CONDUCTOR',
    webAccess: r.acceso_web,
    origin: r.origen ?? (r.device_id ? 'APP' : null),
    deviceId: r.device_id,
    deviceModel: r.modelo,
    plate: r.placa?.trim() || null,
    deviceActive: r.celular_activo !== false,
    requestedAt: iso(r.solicitado_utc)!,
    lastAttemptAt: iso(r.ultimo_intento_utc)!,
    reviewedAt: iso(r.revisado_utc),
    reviewedBy: r.revisado_por,
  };
}

const seleccionar = (columnas: boolean) => `
  SELECT c.id_cuenta, c.correo, c.nombre, c.estado, c.rol, c.device_id,
         ${accesoWebSql('c', columnas)} AS acceso_web, ${columnas ? 'c.origen' : 'CAST(NULL AS varchar(4))'} AS origen,
         COALESCE(d.modelo, c.modelo) AS modelo, v.placa, CONVERT(bit, d.activo) AS celular_activo,
         c.solicitado_utc, c.ultimo_intento_utc, c.revisado_utc, c.revisado_por
  FROM dbo.GPS_CuentasGoogleMoviles c
  LEFT JOIN dbo.GPS_DispositivosMoviles d ON d.device_id = c.device_id
  LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo = d.id_vehiculo AND v.activo = 1`;

/**
 * Cuentas de Google de la app, separadas de los usuarios del ERP. Una cuenta
 * nueva queda PENDIENTE; solo entra cuando un administrador la aprueba en la web.
 */
@Injectable()
export class MobileGoogleAccountsService {
  constructor(private readonly database: DatabaseService, private readonly vigencia: AccessValidityService) {}

  /**
   * Registra el intento de ingreso (o lo crea como PENDIENTE) y devuelve la cuenta.
   * También da de alta el celular en GPS_DispositivosMoviles para que la web
   * pueda asignarle un camión antes de aprobar la cuenta.
   */
  async registrarIntento(identidad: GoogleIdentity, deviceId: string | null, modelo: string | null, ip: string | null,
    origen: OrigenAcceso = 'APP'): Promise<CuentaGoogle> {
    const pool = await this.database.pool;
    const columnas = await hayColumnasWeb(this.database);
    const result = await pool.request()
      .input('sub', sql.VarChar(64), identidad.subject.slice(0, 64))
      .input('correo', sql.VarChar(150), identidad.email.slice(0, 150))
      .input('nombre', sql.NVarChar(150), identidad.name?.slice(0, 150) ?? null)
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('modelo', sql.NVarChar(120), modelo)
      .input('ip', sql.VarChar(45), ip)
      .input('origen', sql.VarChar(4), origen)
      .query<CuentaRow>(`
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        DECLARE @cambio TABLE (accion nvarchar(10));
        MERGE dbo.GPS_CuentasGoogleMoviles WITH (HOLDLOCK) AS c
        USING (SELECT @sub AS google_sub) AS s ON c.google_sub = s.google_sub
        WHEN MATCHED THEN UPDATE SET
          correo = @correo,
          nombre = COALESCE(@nombre, c.nombre),
          device_id = COALESCE(@deviceId, c.device_id),
          modelo = COALESCE(@modelo, c.modelo),
          ultimo_intento_utc = sysutcdatetime()
        WHEN NOT MATCHED THEN INSERT (google_sub, correo, nombre, device_id, modelo${columnas ? ', origen' : ''})
          VALUES (@sub, @correo, @nombre, @deviceId, @modelo${columnas ? ', @origen' : ''})
        OUTPUT $action INTO @cambio;

        IF OBJECT_ID(N'dbo.GPS_AuditoriaAccesos', N'U') IS NOT NULL
          INSERT INTO dbo.GPS_AuditoriaAccesos (accion, cuenta, device_id, ip${columnas ? ', origen' : ''})
          SELECT 'SOLICITUD', @correo, @deviceId, @ip${columnas ? ', @origen' : ''} FROM @cambio WHERE accion = 'INSERT';

        IF @deviceId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.GPS_DispositivosMoviles WHERE device_id = @deviceId)
          INSERT INTO dbo.GPS_DispositivosMoviles (device_id, modelo, ultimo_usuario)
          VALUES (@deviceId, @modelo, LEFT(@correo, 50));
        COMMIT;

        ${seleccionar(columnas)}
        WHERE c.google_sub = @sub;
      `);
    const row = result.recordset[0];
    if (!row) throw new NotFoundException('No se pudo registrar la cuenta de Google.');
    return aCuenta(row);
  }

  /** Cuenta ya registrada, sin modificar nada. */
  async buscarPorSub(sub: string): Promise<CuentaGoogle | null> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('sub', sql.VarChar(64), sub.slice(0, 64))
      .query<CuentaRow>(`${seleccionar(await hayColumnasWeb(this.database))} WHERE c.google_sub = @sub;`);
    return result.recordset[0] ? aCuenta(result.recordset[0]) : null;
  }

  /** Cuenta aprobada que puede entrar a la web, por correo. */
  async buscarConAccesoWeb(correo: string): Promise<CuentaGoogle | null> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('correo', sql.VarChar(150), correo.slice(0, 150))
      .query<CuentaRow>(`${seleccionar(await hayColumnasWeb(this.database))} WHERE c.correo = @correo AND c.estado = 'APROBADA';`);
    const cuenta = result.recordset[0] ? aCuenta(result.recordset[0]) : null;
    return cuenta && cuenta.webAccess !== 'NO' ? cuenta : null;
  }

  async list(): Promise<CuentaGoogle[]> {
    const pool = await this.database.pool;
    const result = await pool.request().query<CuentaRow>(`
      ${seleccionar(await hayColumnasWeb(this.database))}
      ORDER BY CASE c.estado WHEN 'PENDIENTE' THEN 0 WHEN 'APROBADA' THEN 1 ELSE 2 END,
               c.ultimo_intento_utc DESC;
    `);
    return result.recordset.map(aCuenta);
  }

  /**
   * Una persona bloqueada no pasa directo a aprobada: al desbloquearla vuelve a PENDIENTE y se aprueba de nuevo.
   * Cambia el estado y, si se envían, el rol de la app y el permiso de la web (lo que falta se conserva). El cambio y su auditoría se guardan juntos.
   */
  async setEstado(id: number, estado: unknown, autor: AutorCambio, rol?: unknown, accesoWeb?: unknown): Promise<CuentaGoogle> {
    if (!ESTADOS.includes(estado as EstadoCuentaGoogle)) {
      throw new BadRequestException('status debe ser PENDIENTE, APROBADA o RECHAZADA.');
    }
    if (rol !== undefined && rol !== null && !ROLES.includes(rol as RolCuentaGoogle)) {
      throw new BadRequestException('role debe ser CONDUCTOR, SUPERVISOR o ADMIN.');
    }
    if (accesoWeb !== undefined && accesoWeb !== null && !ACCESOS_WEB.includes(accesoWeb as AccesoWeb)) {
      throw new BadRequestException('webAccess debe ser NO, CONSULTA o ADMIN.');
    }
    const pool = await this.database.pool;
    const columnas = await hayColumnasWeb(this.database);
    if (!columnas && accesoWeb && accesoWeb !== (rol === 'ADMIN' ? 'ADMIN' : 'NO')) {
      throw new ServiceUnavailableException('El permiso separado para la web aún no está activado en la base de datos. Avisa a Sistemas.');
    }
    const result = await pool.request()
      .input('id', sql.Int, id)
      .input('estado', sql.VarChar(12), estado)
      .input('revisadoPor', sql.VarChar(50), autor.usuario?.slice(0, 50) ?? null)
      .input('autor', sql.NVarChar(150), autor.usuario)
      .input('ip', sql.VarChar(45), autor.ip)
      .input('rol', sql.VarChar(12), (rol as string | null | undefined) ?? null)
      .input('accesoWeb', sql.VarChar(12), (accesoWeb as string | null | undefined) ?? null)
      .query<CuentaRow>(`
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        DECLARE @cambio TABLE (correo varchar(150), device_id varchar(128), estado_antes varchar(12), estado varchar(12),
                               rol_antes varchar(12), rol varchar(12), web_antes varchar(12), web varchar(12));
        UPDATE dbo.GPS_CuentasGoogleMoviles
        SET estado = @estado, rol = COALESCE(@rol, rol),${columnas ? ' acceso_web = COALESCE(@accesoWeb, acceso_web),' : ''} revisado_utc = sysutcdatetime(), revisado_por = @revisadoPor
        OUTPUT inserted.correo, inserted.device_id, deleted.estado, inserted.estado, deleted.rol, inserted.rol,
               ${accesoWebSql('deleted', columnas)}, ${accesoWebSql('inserted', columnas)} INTO @cambio
        WHERE id_cuenta = @id AND NOT (estado = 'RECHAZADA' AND @estado = 'APROBADA');

        IF OBJECT_ID(N'dbo.GPS_AuditoriaAccesos', N'U') IS NOT NULL
          INSERT INTO dbo.GPS_AuditoriaAccesos (accion, cuenta, device_id, rol, detalle, realizado_por, ip)
          SELECT CASE WHEN estado_antes <> estado THEN estado ELSE 'ROL' END, correo, device_id, rol,
                 NULLIF(CONCAT(CASE WHEN ISNULL(rol_antes, '') <> ISNULL(rol, '') THEN N'Rol anterior: ' + ISNULL(rol_antes, 'ninguno') + N'. ' END,
                               CASE WHEN web_antes <> web THEN N'Acceso a la web: ' + web + N' (antes: ' + web_antes + N').' END), N''), @autor, @ip
          FROM @cambio
          WHERE estado_antes <> estado OR ISNULL(rol_antes, '') <> ISNULL(rol, '') OR web_antes <> web;
        COMMIT;

        ${seleccionar(columnas)}
        WHERE c.id_cuenta = @id;
      `);
    this.vigencia.olvidar();
    const row = result.recordset[0];
    if (!row) throw new NotFoundException('Cuenta de Google no encontrada.');
    if (row.estado === 'RECHAZADA' && estado === 'APROBADA') {
      throw new ConflictException('Esta persona está bloqueada. Desbloquéala primero: volverá a Solicitudes y ahí la apruebas.');
    }
    return aCuenta(row);
  }

  /** Para renovar la sesión: la cuenta (por correo) sigue aprobada. */
  async estaAprobada(correo: string): Promise<boolean> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('correo', sql.VarChar(150), correo)
      .query<{ ok: number }>(`
        SELECT TOP (1) 1 AS ok FROM dbo.GPS_CuentasGoogleMoviles
        WHERE correo = @correo AND estado = 'APROBADA';
      `);
    return result.recordset.length > 0;
  }
}
