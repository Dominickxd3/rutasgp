import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type { DeviceActivity, MobileConnection, MobileDiagnostics } from '../tipos/mobile-diagnostics.types';

const ACTIVITY_LIMIT = 20;
/** SQL Server: el objeto no existe (script de la tabla aún sin ejecutar). */
const missingTable = (error: unknown) => (error as { number?: number })?.number === 208;

interface DiagnosticsRow {
  device_id: string;
  observado_utc: Date;
  bateria_pct: number | null;
  cargando: boolean | null;
  ahorro_energia: boolean | null;
  sin_restriccion_bateria: boolean | null;
  servicio_gps: boolean | null;
  ubicacion_habilitada: boolean | null;
  permiso_ubicacion_precisa: boolean | null;
  permiso_segundo_plano: boolean | null;
  precision_m: number | null;
  conexion: MobileConnection | null;
  posiciones_pendientes: number | null;
  almacenamiento_libre_bytes: string | number | null;
  almacenamiento_total_bytes: string | number | null;
  version_app: string | null;
  version_codigo: number | null;
}

/** Avisos de batería: al bajar de 20 % y otra vez al bajar de 10 %, si no está cargando. */
const nivelSql = (bateria: string, cargando: string) =>
  `CASE WHEN ISNULL(${cargando}, 0) = 1 OR ${bateria} IS NULL OR ${bateria} > 20 THEN 0 WHEN ${bateria} > 10 THEN 1 ELSE 2 END`;

const optional = (value: string | number | null) => (value === null ? null : Number(value));

/** Diagnóstico técnico de cada celular y su actividad (asignaciones y avisos). */
@Injectable()
export class MobileDiagnosticsService {
  private readonly logger = new Logger(MobileDiagnosticsService.name);

  constructor(private readonly database: DatabaseService) {}

  /** Guarda el último diagnóstico; uno más antiguo que el guardado se ignora. */
  async save(deviceId: string, data: MobileDiagnostics): Promise<{ saved: true }> {
    const pool = await this.database.pool;
    await this.anotarBateria(deviceId, data);
    try {
      await pool.request()
        .input('device', sql.VarChar(128), deviceId)
        .input('observed', sql.DateTime2(3), new Date(data.observedAt))
        .input('battery', sql.TinyInt, data.batteryPercent)
        .input('charging', sql.Bit, data.charging)
        .input('powerSave', sql.Bit, data.powerSaveMode)
        .input('unrestricted', sql.Bit, data.batteryUnrestricted)
        .input('service', sql.Bit, data.gpsServiceRunning)
        .input('location', sql.Bit, data.locationEnabled)
        .input('precise', sql.Bit, data.preciseLocationGranted)
        .input('background', sql.Bit, data.backgroundLocationGranted)
        .input('accuracy', sql.Decimal(8, 2), data.accuracyMeters)
        .input('connection', sql.VarChar(20), data.connection)
        .input('pending', sql.Int, data.pendingPositions)
        .input('storageFree', sql.BigInt, data.storageFreeBytes)
        .input('storageTotal', sql.BigInt, data.storageTotalBytes)
        .input('versionName', sql.VarChar(30), data.appVersionName)
        .input('versionCode', sql.Int, data.appVersionCode)
        .query(`
          MERGE dbo.GPS_DiagnosticoMovil WITH (HOLDLOCK) AS d
          USING (SELECT @device AS device_id) AS s ON d.device_id = s.device_id
          WHEN MATCHED AND d.observado_utc <= @observed THEN UPDATE SET
            observado_utc = @observed, recibido_utc = sysutcdatetime(), bateria_pct = @battery, cargando = @charging,
            ahorro_energia = @powerSave, sin_restriccion_bateria = @unrestricted, servicio_gps = @service,
            ubicacion_habilitada = @location, permiso_ubicacion_precisa = @precise, permiso_segundo_plano = @background,
            precision_m = @accuracy, conexion = @connection, posiciones_pendientes = @pending,
            almacenamiento_libre_bytes = @storageFree, almacenamiento_total_bytes = @storageTotal,
            version_app = @versionName, version_codigo = @versionCode
          WHEN NOT MATCHED THEN INSERT
            (device_id, observado_utc, bateria_pct, cargando, ahorro_energia, sin_restriccion_bateria, servicio_gps,
             ubicacion_habilitada, permiso_ubicacion_precisa, permiso_segundo_plano, precision_m, conexion,
             posiciones_pendientes, almacenamiento_libre_bytes, almacenamiento_total_bytes, version_app, version_codigo)
          VALUES
            (@device, @observed, @battery, @charging, @powerSave, @unrestricted, @service,
             @location, @precise, @background, @accuracy, @connection,
             @pending, @storageFree, @storageTotal, @versionName, @versionCode);
        `);
    } catch (error) {
      if (missingTable(error)) throw new ServiceUnavailableException('El diagnóstico de celulares aún no está habilitado.');
      throw error;
    }
    return { saved: true };
  }

  /** Deja escrito cuándo bajó la batería, comparando con el diagnóstico anterior. No debe impedir que se guarde el nuevo. */
  private async anotarBateria(deviceId: string, { batteryPercent, charging, observedAt }: MobileDiagnostics): Promise<void> {
    if (batteryPercent === null || batteryPercent > 20 || charging) return;
    try {
      await (await this.database.pool).request()
        .input('device', sql.VarChar(128), deviceId)
        .input('observed', sql.DateTime2(3), new Date(observedAt))
        .input('battery', sql.TinyInt, batteryPercent)
        .input('charging', sql.Bit, charging)
        .query(`
          INSERT INTO dbo.GPS_AlertasBateriaMovil (device_id, bateria_pct, observado_utc)
          SELECT @device, @battery, @observed
          WHERE NOT EXISTS (
            SELECT 1 FROM dbo.GPS_DiagnosticoMovil d WHERE d.device_id = @device
              AND (d.observado_utc > @observed OR ${nivelSql('d.bateria_pct', 'd.cargando')} >= ${nivelSql('@battery', '@charging')}));`);
    } catch (error) {
      // 208: falta ejecutar 047_alertas_bateria_celular.sql
      if (!missingTable(error)) this.logger.warn(`No se anotó la batería baja: ${error instanceof Error ? error.message : error}`);
    }
  }

  /** Último diagnóstico por celular. Vacío si la tabla todavía no existe. */
  async latest(): Promise<Map<string, MobileDiagnostics>> {
    const pool = await this.database.pool;
    try {
      const { recordset } = await pool.request().query<DiagnosticsRow>(`
        SELECT device_id, observado_utc, bateria_pct, cargando, ahorro_energia, sin_restriccion_bateria, servicio_gps,
               ubicacion_habilitada, permiso_ubicacion_precisa, permiso_segundo_plano,
               CONVERT(float, precision_m) AS precision_m, conexion, posiciones_pendientes,
               almacenamiento_libre_bytes, almacenamiento_total_bytes, version_app, version_codigo
        FROM dbo.GPS_DiagnosticoMovil;
      `);
      return new Map(recordset.map((row) => [row.device_id, {
        observedAt: row.observado_utc.toISOString(),
        batteryPercent: row.bateria_pct,
        charging: row.cargando,
        powerSaveMode: row.ahorro_energia,
        batteryUnrestricted: row.sin_restriccion_bateria,
        gpsServiceRunning: row.servicio_gps,
        locationEnabled: row.ubicacion_habilitada,
        preciseLocationGranted: row.permiso_ubicacion_precisa,
        backgroundLocationGranted: row.permiso_segundo_plano,
        accuracyMeters: row.precision_m,
        connection: row.conexion,
        pendingPositions: row.posiciones_pendientes,
        storageFreeBytes: optional(row.almacenamiento_libre_bytes),
        storageTotalBytes: optional(row.almacenamiento_total_bytes),
        appVersionName: row.version_app,
        appVersionCode: row.version_codigo,
      }]));
    } catch (error) {
      if (missingTable(error)) return new Map();
      throw error;
    }
  }

  /** Asignaciones y avisos de un celular, del más reciente al más antiguo. */
  async activity(deviceId: string): Promise<DeviceActivity> {
    const pool = await this.database.pool;
    const query = <T>(text: string) => pool.request()
      .input('device', sql.VarChar(128), deviceId)
      .input('limit', sql.Int, ACTIVITY_LIMIT)
      .query<T>(text)
      .then((result) => result.recordset, (error: unknown) => {
        if (missingTable(error)) return [] as T[];
        throw error;
      });
    const [assignments, notices] = await Promise.all([
      query<{ plate: string; from: Date; to: Date | null; assignedBy: string | null }>(`
        SELECT TOP (@limit) RTRIM(v.placa) AS plate, h.desde_utc AS [from], h.hasta_utc AS [to], h.asignado_por AS assignedBy
        FROM dbo.GPS_HistorialAsignacionCelular h
        JOIN dbo.Vehiculos v ON v.id_vehiculo = h.id_vehiculo
        WHERE h.device_id = @device
        ORDER BY h.desde_utc DESC, h.id_historial DESC;
      `),
      query<{ state: string; plate: string | null; observedAt: Date }>(`
        SELECT TOP (@limit) estado AS state, placa AS plate, observado_utc AS observedAt
        FROM dbo.GPS_EstadosUbicacionMovil
        WHERE device_id = @device
        ORDER BY observado_utc DESC, recibido_utc DESC;
      `),
    ]);
    return {
      assignments: assignments.map((row) => ({ ...row, from: row.from.toISOString(), to: row.to?.toISOString() ?? null })),
      notices: notices.map((row) => ({ ...row, plate: row.plate?.trim() || null, observedAt: row.observedAt.toISOString() })),
    };
  }
}
