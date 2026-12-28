import { BadRequestException,Injectable,Logger,NotFoundException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../../../baseDatos/database.service';
import { GeofencesService } from '../../geocercas/servicios/geofences.service';
import type {
MobileDeviceConfig,
MobileDeviceIdentity,
MobileDeviceRow,MobileGeofence,MobileLocationNotice
} from '../tipos/mobile-device.types';
import { AccessValidityService, type AutorCambio } from '../../accesoMovil/mobile-auth.module';
import { AccountDeviceLinkService } from '../../accesoMovil/servicios/account-device-link.service';
import { ClientGeofencesService } from '../../geocercasClientes/servicios/client-geofences.service';
import { TrasbordosService } from '../../trasbordos/trasbordos.module';
import { DespachoCelularService } from './despacho-celular.service';
import { MobileDiagnosticsService } from './mobile-diagnostics.service';
import { phoneVehicleIdentity } from '../utilidades/track-comparison';

const SIN_IDENTIDAD: MobileDeviceIdentity = { imei: null, imei2: null, serialNumber: null };

interface AssignedVehicleRow {
  id_vehiculo: number | null;
  id_unidad_proveedor: number | null;
  placa: string | null;
}

/** Registro de celulares: alta, lista, identidad, estado y camión asignado. */
@Injectable()
export class MobileDeviceService {
  private readonly logger = new Logger(MobileDeviceService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly geofences: GeofencesService,
    private readonly clientGeofences: ClientGeofencesService,
    private readonly vinculos: AccountDeviceLinkService,
    private readonly diagnostics: MobileDiagnosticsService,
    private readonly vigencia: AccessValidityService,
    private readonly despachos: DespachoCelularService,
    private readonly trasbordos: TrasbordosService,
  ) {}

  /**
   * Registra el contacto del celular (si es nuevo queda "pendiente de asignar")
   * y devuelve el camión asignado desde la web y las geocercas activas.
   */
  async config(deviceId: string, username: string | null, model: string | null): Promise<MobileDeviceConfig> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('username', sql.VarChar(50), username)
      .input('model', sql.NVarChar(120), model)
      .query<AssignedVehicleRow>(`
        MERGE dbo.GPS_DispositivosMoviles WITH (HOLDLOCK) AS d
        USING (SELECT @deviceId AS device_id) AS s ON d.device_id = s.device_id
        WHEN MATCHED THEN UPDATE SET
          ultimo_contacto_utc = sysutcdatetime(),
          ultimo_usuario = COALESCE(@username, d.ultimo_usuario),
          modelo = COALESCE(@model, d.modelo)
        WHEN NOT MATCHED THEN INSERT (device_id, modelo, ultimo_usuario)
          VALUES (@deviceId, @model, @username);

        SELECT v.id_vehiculo, v.id_unidad_proveedor, v.placa
        FROM dbo.GPS_DispositivosMoviles d
        LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo = d.id_vehiculo AND v.activo = 1
        WHERE d.device_id = @deviceId AND d.activo = 1;
      `);

    const row = result.recordset[0];
    const vehicle = row?.id_vehiculo && row.id_unidad_proveedor && row.placa
      ? { providerUnitId: Number(row.id_unidad_proveedor), plate: row.placa.trim(), name: row.placa.trim() }
      : null;

    // Las geocercas de la web son las sedes de la empresa (almacenes): tipo BASE.
    const stored = await this.geofences.getActiveGeofences();
    const geofences: MobileGeofence[] = stored
      .filter((g) => g.tipoForma === 'POLIGONO' && g.vertices.length >= 3)
      .map((g) => ({
        id: g.idGeocerca,
        name: g.nombre === g.sedeNombre ? g.nombre : `${g.sedeNombre} - ${g.nombre}`,
        type: 'BASE' as const,
        shape: 'polygon' as const,
        points: g.vertices.map((v) => [v.latitude, v.longitude] as [number, number]),
      }));

    // Geocercas de clientes dibujadas en la web: una parada dentro = posible entrega
    let clientes: Awaited<ReturnType<ClientGeofencesService['list']>> = [];
    try {
      clientes = await this.clientGeofences.list();
      for (const client of clientes) {
        const id = `cli-${client.id}`.slice(0, 64);
        geofences.push(client.geometry.shape === 'circle'
          ? {
              id, name: client.name, type: 'CLIENTE', shape: 'circle',
              latitude: client.geometry.latitude, longitude: client.geometry.longitude,
              radiusMeters: client.geometry.radius,
            }
          : {
              id, name: client.name, type: 'CLIENTE', shape: 'polygon',
              points: client.geometry.vertices.map((v) => [v.latitude, v.longitude] as [number, number]),
            });
      }
    } catch (error) {
      // Sin la tabla (021 aún no ejecutado) el celular sigue con las sedes
      this.logger.warn(`No se pudieron leer las geocercas de clientes: ${error instanceof Error ? error.message : error}`);
    }

    return {
      assigned: vehicle !== null,
      configVersion: new Date().toISOString(),
      vehicle,
      // No hay ruta planificada: el chofer elige el orden de los clientes de su despacho.
      route: null,
      dispatch: vehicle && row?.id_vehiculo ? await this.despachos.leer(Number(row.id_vehiculo), clientes) : null,
      transfers: vehicle && row?.id_vehiculo ? await this.trasbordos.paraCelular(Number(row.id_vehiculo)) : [],
      geofences,
      identity: (await this.identidades([deviceId])).get(deviceId) ?? SIN_IDENTIDAD,
    };
  }

  /**
   * IMEI y número de serie registrados en la web. Si aún no se ejecutó
   * 027_vinculo_cuenta_celular_e_imei.sql, devuelve vacío en lugar de fallar.
   */
  private async identidades(deviceIds?: string[]): Promise<Map<string, MobileDeviceIdentity>> {
    const pool = await this.database.pool;
    const request = pool.request();
    let filtro = '';
    if (deviceIds) {
      if (deviceIds.length === 0) return new Map();
      filtro = 'WHERE device_id IN (' + deviceIds.map((id, i) => {
        request.input(`identityDevice${i}`, sql.VarChar(128), id);
        return `@identityDevice${i}`;
      }).join(', ') + ')';
    }
    try {
      const result = await request.query<{ device_id: string; imei: string | null; imei2: string | null; numero_serie: string | null }>(
        `SELECT device_id, imei, imei2, numero_serie FROM dbo.GPS_DispositivosMoviles ${filtro};`,
      );
      return new Map(result.recordset.map((r) => [r.device_id, {
        imei: r.imei?.trim() || null, imei2: r.imei2?.trim() || null, serialNumber: r.numero_serie?.trim() || null,
      }]));
    } catch (error) {
      if ((error as { number?: number })?.number === 207) return new Map(); // columna inexistente
      throw error;
    }
  }

  /** Guarda IMEI, IMEI 2 y número de serie escritos en la web (vacío = borrar). */
  async setIdentity(deviceId: string, identity: MobileDeviceIdentity): Promise<MobileDeviceRow> {
    const pool = await this.database.pool;
    const result = await pool.request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('imei', sql.VarChar(20), identity.imei)
      .input('imei2', sql.VarChar(20), identity.imei2)
      .input('serie', sql.VarChar(40), identity.serialNumber)
      .query(`
        UPDATE dbo.GPS_DispositivosMoviles
        SET imei = @imei, imei2 = @imei2, numero_serie = @serie
        WHERE device_id = @deviceId;
      `);
    if (!result.rowsAffected?.[0]) throw new NotFoundException('Celular no encontrado.');
    const row = (await this.list()).find((item) => item.deviceId === deviceId);
    if (!row) throw new NotFoundException('Celular no encontrado.');
    return row;
  }

  /** Celulares que han contactado la API, con su camión asignado. */
  async list(): Promise<MobileDeviceRow[]> {
    const pool = await this.database.pool;
    const result = await pool.request().query<MobileDeviceRow>(`
      SELECT d.device_id AS deviceId, d.modelo AS model, d.ultimo_usuario AS lastUser,
             d.primer_contacto_utc AS firstSeenAt, d.ultimo_contacto_utc AS lastSeenAt,
             d.id_vehiculo AS vehicleId, v.placa AS plate, v.id_unidad_proveedor AS providerUnitId,
             d.asignado_por AS assignedBy, d.fecha_asignacion_utc AS assignedAt,
             CONVERT(bit, d.activo) AS active
      FROM dbo.GPS_DispositivosMoviles d
      LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo = d.id_vehiculo
      ORDER BY d.ultimo_contacto_utc DESC;
    `);
    const devices = result.recordset;
    if (devices.length === 0) return devices;
    const phones = devices.map(({ deviceId }) => ({
      deviceId, providerUnitId: phoneVehicleIdentity(deviceId).providerUnitId,
    }));
    // SQL Server 2014 no tiene OPENJSON: los celulares van como VALUES parametrizado.
    // El driver ODBC genera parámetros internos @pN; se usan nombres propios.
    const phoneTable = (request: sql.Request) => '(VALUES ' + phones.map(({ deviceId, providerUnitId }, i) => {
      request.input(`phoneDevice${i}`, sql.VarChar(128), deviceId);
      request.input(`phoneUnit${i}`, sql.Int, providerUnitId);
      return `(@phoneDevice${i}, @phoneUnit${i})`;
    }).join(', ') + ') AS phone(deviceId, providerUnitId)';
    const positionsRequest = pool.request();
    const positions = await positionsRequest
      .query<{ deviceId: string; lastGpsAt: Date | null; latitude: number | null; longitude: number | null }>(`
        SELECT phone.deviceId, point.fecha_gps_utc AS lastGpsAt,
               CONVERT(float, point.latitud) AS latitude, CONVERT(float, point.longitud) AS longitude
        FROM ${phoneTable(positionsRequest)}
        LEFT JOIN dbo.Vehiculos v ON v.id_unidad_proveedor = phone.providerUnitId
        OUTER APPLY (
          SELECT TOP (1) p.fecha_gps_utc, p.latitud, p.longitud
          FROM dbo.GPS_Posiciones p
          WHERE p.id_vehiculo = v.id_vehiculo AND p.fecha_gps_utc <= sysutcdatetime()
          ORDER BY p.fecha_gps_utc DESC
        ) point;
      `);
    const lastGps = new Map(positions.recordset.map(({ deviceId, lastGpsAt }) =>
      [deviceId, lastGpsAt ? new Date(lastGpsAt).toISOString() : null] as const));
    const lastPositions = new Map(positions.recordset.map(({ deviceId, latitude, longitude }) =>
      [deviceId, latitude === null || longitude === null ? null : { latitude, longitude }] as const));
    const noticesRequest = pool.request();
    const phonesSql = phoneTable(noticesRequest);
    const notices = await noticesRequest
      .query<{ deviceId: string; state: MobileLocationNotice['state']; plate: string;
        observedAt: Date; latest: boolean }>(`
        SELECT phone.deviceId, e.estado AS state, e.placa AS plate, e.observado_utc AS observedAt,
               CAST(1 AS bit) AS latest
        FROM ${phonesSql}
        CROSS APPLY (
          SELECT TOP (1) estado, placa, observado_utc
          FROM dbo.GPS_EstadosUbicacionMovil s WHERE s.device_id = phone.deviceId
          ORDER BY observado_utc DESC, recibido_utc DESC
        ) e
        UNION ALL
        SELECT phone.deviceId, e.estado, e.placa, e.observado_utc, CAST(0 AS bit)
        FROM ${phonesSql}
        CROSS APPLY (
          SELECT TOP (1) estado, placa, observado_utc
          FROM dbo.GPS_EstadosUbicacionMovil s
          WHERE s.device_id = phone.deviceId AND s.estado <> 'UBICACION_ACTIVADA'
          ORDER BY observado_utc DESC, recibido_utc DESC
        ) e;
      `);
    const states = new Map<string, MobileLocationNotice>();
    const incidents = new Map<string, MobileLocationNotice>();
    for (const notice of notices.recordset) {
      (notice.latest ? states : incidents).set(notice.deviceId, {
        state: notice.state, plate: notice.plate, observedAt: new Date(notice.observedAt).toISOString(),
      });
    }
    const identidades = await this.identidades();
    const diagnostics = await this.diagnostics.latest();
    const cuentas = new Map<string, string[]>();
    for (const vinculo of await this.vinculos.list()) {
      cuentas.set(vinculo.deviceId, [...(cuentas.get(vinculo.deviceId) ?? []), vinculo.account]);
    }
    return devices.map((device) => ({
      ...device, lastGpsAt: lastGps.get(device.deviceId) ?? null,
      locationState: states.get(device.deviceId) ?? null,
      lastLocationIncident: incidents.get(device.deviceId) ?? null,
      lastPosition: lastPositions.get(device.deviceId) ?? null,
      diagnostics: diagnostics.get(device.deviceId) ?? null,
      identity: identidades.get(device.deviceId) ?? SIN_IDENTIDAD,
      linkedAccounts: cuentas.get(device.deviceId) ?? [],
    }));
  }

  /** Retira o reactiva un celular; retirado, la app deja de funcionar en él. Queda en la auditoría de accesos. */
  async setActive(deviceId: string, active: boolean, autor: AutorCambio): Promise<MobileDeviceRow> {
    const pool = await this.database.pool;
    await pool.request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('active', sql.Bit, active)
      .input('autor', sql.NVarChar(150), autor.usuario)
      .input('ip', sql.VarChar(45), autor.ip)
      .query(`
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        DECLARE @cambio TABLE (antes bit);
        UPDATE dbo.GPS_DispositivosMoviles
        SET activo = @active,
            id_vehiculo = CASE WHEN @active = 0 THEN NULL ELSE id_vehiculo END,
            asignado_por = CASE WHEN @active = 0 THEN NULL ELSE asignado_por END,
            fecha_asignacion_utc = CASE WHEN @active = 0 THEN NULL ELSE fecha_asignacion_utc END
        OUTPUT deleted.activo INTO @cambio
        WHERE device_id = @deviceId;

        IF OBJECT_ID(N'dbo.GPS_AuditoriaAccesos', N'U') IS NOT NULL
          INSERT INTO dbo.GPS_AuditoriaAccesos (accion, cuenta, device_id, realizado_por, ip)
          SELECT CASE WHEN @active = 0 THEN 'CELULAR_RETIRADO' ELSE 'CELULAR_REACTIVADO' END,
                 (SELECT TOP (1) cuenta FROM dbo.GPS_VinculoCuentaCelular WHERE device_id = @deviceId ORDER BY ultimo_ingreso_utc DESC),
                 @deviceId, @autor, @ip
          FROM @cambio WHERE antes <> @active;
        COMMIT;
      `);
    this.vigencia.olvidar();
    const row = (await this.list()).find((item) => item.deviceId === deviceId);
    if (!row) throw new NotFoundException('Celular no encontrado.');
    return row;
  }

  /** Asigna (o quita con null) el camión de un celular. */
  async assignVehicle(deviceId: string, vehicleId: number | null, assignedBy: string | null): Promise<MobileDeviceRow> {
    const pool = await this.database.pool;
    if (vehicleId !== null) {
      const exists = await pool.request()
        .input('vehicleId', sql.Int, vehicleId)
        .query<{ ok: number }>('SELECT 1 AS ok FROM dbo.Vehiculos WHERE id_vehiculo = @vehicleId AND activo = 1;');
      if (exists.recordset.length === 0) throw new BadRequestException('El vehículo no existe o está inactivo.');
    }
    const updated = await pool.request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('vehicleId', sql.Int, vehicleId)
      .input('assignedBy', sql.VarChar(50), assignedBy)
      .query(`
        UPDATE dbo.GPS_DispositivosMoviles
        SET id_vehiculo = @vehicleId, asignado_por = @assignedBy, fecha_asignacion_utc = sysutcdatetime()
        WHERE device_id = @deviceId AND activo = 1;
      `);
    if ((updated.rowsAffected[0] ?? 0) === 0) {
      throw new NotFoundException('El celular aún no se ha conectado a la web.');
    }
    const row = (await this.list()).find((item) => item.deviceId === deviceId);
    if (!row) throw new NotFoundException('El celular aún no se ha conectado a la web.');
    return row;
  }
}
