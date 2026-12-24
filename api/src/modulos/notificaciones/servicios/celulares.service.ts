import { Injectable } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { MobileStopsService, phoneVehicleIdentity } from '../../dispositivosMoviles/mobile-device.module';
import { GeofencesService, isInsideSede } from '../../geocercas/geofences.module';
import { ClientGeofencesService, insideZone } from '../../geocercasClientes/client-geofences.module';
import type { FleetNotification, NotificationKind } from '../tipos/notification.types';
import { AVISO_DE_ESTADO, avisoDeParada, horaReal, PARADA_LARGA_MS, placaEn, type Asignacion } from '../utilidades/celulares';
import { collectorOutages, SIGNAL_LOST_MOVING_MS, SIGNAL_LOST_MS, signalChanges } from '../utilidades/signal-gaps';

/** Tolerancia del borde de la sede y velocidad desde la que se considera en marcha. */
const BORDE_SEDE_M = 20;
const EN_MARCHA_KMH = 5;
/** Una lectura más antigua que esto ya no dice dónde estaba el celular. */
const POSICION_VIGENTE_MIN = 30;

interface Celular { deviceId: string; unitId: string; model: string | null; asignaciones: Asignacion[] }

/** Novedades de los celulares GPS en uso: comunicación, ubicación, batería, paradas largas y paso por las sedes. */
@Injectable()
export class CelularesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly geofences: GeofencesService,
    private readonly clientGeofences: ClientGeofencesService,
    private readonly stops: MobileStopsService,
  ) {}

  async list(from: Date, to: Date): Promise<FleetNotification[]> {
    const celulares = await this.celulares();
    if (celulares.length === 0) return [];
    const partes = await Promise.all([
      this.sedes(celulares, from, to), this.silencios(celulares, from, to), this.estados(celulares, from, to), this.bateria(celulares, from, to),
      this.paradas(celulares, from, to)]);
    return this.conPosicion(partes.flat());
  }

  private async celulares(): Promise<Celular[]> {
    const pool = await this.database.pool;
    const [equipos, historial] = await Promise.all([
      sqlRequest(pool, 15_000).query<{ deviceId: string; model: string | null }>(
        'SELECT device_id AS deviceId, modelo AS model FROM dbo.GPS_DispositivosMoviles WHERE activo = 1;'),
      sqlRequest(pool, 15_000).query<{ deviceId: string; plate: string; desde: Date; hasta: Date | null }>(`
        SELECT h.device_id AS deviceId, RTRIM(v.placa) AS plate, h.desde_utc AS desde, h.hasta_utc AS hasta
        FROM dbo.GPS_HistorialAsignacionCelular h JOIN dbo.Vehiculos v ON v.id_vehiculo = h.id_vehiculo
        ORDER BY h.desde_utc DESC, h.id_historial DESC;`),
    ]);
    return equipos.recordset.map(({ deviceId, model }) => ({
      deviceId, model, unitId: String(phoneVehicleIdentity(deviceId).providerUnitId),
      asignaciones: historial.recordset.filter((fila) => fila.deviceId === deviceId)
        .map(({ plate, desde, hasta }) => ({ plate, desde: desde.getTime(), hasta: hasta?.getTime() ?? null })),
    }));
  }

  private aviso(celular: Celular, id: string, kind: NotificationKind, at: Date, extra: Partial<FleetNotification> & Pick<NonNullable<FleetNotification['phone']>, 'battery' | 'last' | 'moving' | 'stop' | 'position'> = {}): FleetNotification {
    const { battery, last, moving, stop, position, ...resto } = extra;
    return { id, kind, unitId: celular.unitId, plate: placaEn(celular.asignaciones, at.getTime()) ?? celular.model?.replace(/ \(.*\)$/, '') ?? 'Celular sin camión', sede: null, at: at.toISOString(),
      phone: { deviceId: celular.deviceId, model: celular.model, battery, last, moving, stop, position }, ...resto };
  }

  private async sedes(celulares: Celular[], from: Date, to: Date): Promise<FleetNotification[]> {
    const { recordset } = await (await this.request(from, to)).query<{ id: number; unitId: string; type: string; sede: string; at: Date }>(`
      SELECT e.id_evento AS id, CONVERT(varchar(40), v.id_unidad_proveedor) AS unitId, e.tipo_evento AS type, s.nombre AS sede, e.fecha_gps_utc AS at
      FROM dbo.GPS_GeocercaEventos e
      JOIN dbo.Vehiculos v ON v.id_vehiculo = e.id_vehiculo
      JOIN dbo.GPS_Sedes s ON s.id_sede = e.id_sede
      WHERE e.estado <> 'DESCARTADO' AND v.placa LIKE 'CEL-%' AND e.fecha_gps_utc >= @from AND e.fecha_gps_utc <= @to;`);
    return this.conCelular(celulares, recordset, 'unitId').map(([celular, fila]) =>
      this.aviso(celular, `celular-evento-${fila.id}`, fila.type === 'SALIDA' ? 'celular-salida' : 'celular-ingreso', fila.at, { sede: fila.sede }));
  }

  /** Media hora sin recibir posiciones, o 10 minutos si iba en marcha. Se mide por la hora en que llegaron, no por la del GPS: sin internet el celular las manda después. */
  private async silencios(celulares: Celular[], from: Date, to: Date): Promise<FleetNotification[]> {
    const [huecos, recolecciones] = await Promise.all([
      (await this.request(from, to)).query<{ unitId: string; last: Date; next: Date | null; moving: boolean }>(`
        WITH lecturas AS (
          SELECT p.id_vehiculo, p.fecha_recepcion_utc AS at, p.fecha_gps_utc AS gps, p.velocidad_kmh AS velocidad FROM dbo.GPS_Posiciones p
          JOIN dbo.Vehiculos v ON v.id_vehiculo = p.id_vehiculo
          WHERE v.placa LIKE 'CEL-%' AND p.fecha_gps_utc >= DATEADD(day, -1, @from) AND p.fecha_gps_utc <= DATEADD(hour, 1, @to)
          UNION ALL
          SELECT v.id_vehiculo, b.fecha_recepcion_utc, b.fecha_gps_utc, b.velocidad_kmh FROM dbo.Vehiculos v
          CROSS APPLY (SELECT TOP (1) p.fecha_recepcion_utc, p.fecha_gps_utc, p.velocidad_kmh FROM dbo.GPS_Posiciones p
                       WHERE p.id_vehiculo = v.id_vehiculo AND p.fecha_gps_utc < DATEADD(day, -1, @from) ORDER BY p.fecha_gps_utc DESC) b
          WHERE v.placa LIKE 'CEL-%'
        ), pares AS (
          SELECT id_vehiculo, at AS last, LEAD(at) OVER (PARTITION BY id_vehiculo ORDER BY at, gps) AS next,
            CONVERT(bit, CASE WHEN velocidad > ${EN_MARCHA_KMH} THEN 1 ELSE 0 END) AS moving FROM lecturas WHERE at <= @to
        )
        SELECT CONVERT(varchar(40), v.id_unidad_proveedor) AS unitId, g.last, g.next, g.moving
        FROM pares g JOIN dbo.Vehiculos v ON v.id_vehiculo = g.id_vehiculo
        WHERE DATEDIFF(second, g.last, ISNULL(g.next, @to)) >= CASE WHEN g.moving = 1 THEN ${SIGNAL_LOST_MOVING_MS / 1_000} ELSE ${SIGNAL_LOST_MS / 1_000} END;`),
      (await this.request(from, to)).query<{ at: Date }>(`
        SELECT fecha_inicio_utc AS at FROM dbo.GPS_Recolecciones
        WHERE estado = 'COMPLETADO' AND fecha_inicio_utc >= DATEADD(minute, -45, @from) AND fecha_inicio_utc <= @to;`),
    ]);
    const start = from.getTime();
    const end = to.getTime();
    // Si el servidor estuvo detenido no se culpa al celular
    const cortes = collectorOutages(recolecciones.recordset.map(({ at }) => at.getTime()), start - 45 * 60_000, end);
    return this.conCelular(celulares, huecos.recordset, 'unitId').flatMap(([celular, { last, next, moving }]) =>
      signalChanges({ last: last.getTime(), next: next?.getTime() ?? null }, cortes, start, end, moving ? SIGNAL_LOST_MOVING_MS : SIGNAL_LOST_MS).map(({ kind, at }) =>
        this.aviso(celular, `celular-${kind}-${celular.unitId}-${last.getTime()}`, kind === 'senal' ? 'celular-senal' : 'celular-sin-senal',
          new Date(at), { last: last.toISOString(), moving })));
  }

  private async estados(celulares: Celular[], from: Date, to: Date): Promise<FleetNotification[]> {
    const { recordset } = await (await this.request(from, to)).query<{ id: string; deviceId: string; state: string; observado: Date; recibido: Date }>(`
      SELECT CONVERT(varchar(36), evento_id) AS id, device_id AS deviceId, estado AS state, observado_utc AS observado, recibido_utc AS recibido
      FROM dbo.GPS_EstadosUbicacionMovil WHERE recibido_utc >= @from AND recibido_utc <= @to;`);
    return this.conCelular(celulares, recordset, 'deviceId').flatMap(([celular, fila]) => {
      const kind = AVISO_DE_ESTADO[fila.state];
      return kind ? [this.aviso(celular, `celular-estado-${fila.id}`, kind, horaReal(fila.observado, fila.recibido))] : [];
    });
  }

  private async bateria(celulares: Celular[], from: Date, to: Date): Promise<FleetNotification[]> {
    try {
      const { recordset } = await (await this.request(from, to)).query<{ id: number; deviceId: string; battery: number; observado: Date; recibido: Date }>(`
        SELECT id_alerta AS id, device_id AS deviceId, bateria_pct AS battery, observado_utc AS observado, recibido_utc AS recibido
        FROM dbo.GPS_AlertasBateriaMovil WHERE recibido_utc >= @from AND recibido_utc <= @to;`);
      return this.conCelular(celulares, recordset, 'deviceId').map(([celular, fila]) =>
        this.aviso(celular, `celular-bateria-${fila.id}`, 'celular-bateria', horaReal(fila.observado, fila.recibido), { battery: fila.battery }));
    } catch (error) {
      // Falta ejecutar 047_alertas_bateria_celular.sql: el resto de avisos sigue saliendo
      if ((error as { number?: number })?.number === 208) return [];
      throw error;
    }
  }

  /** Detenido 10 minutos o más fuera de la sede y de las geocercas de clientes. */
  private async paradas(celulares: Celular[], from: Date, to: Date): Promise<FleetNotification[]> {
    const [{ recordset }, sedes, clientes, motivos] = await Promise.all([
      (await this.request(from, to)).query<{ id: string; deviceId: string; inicio: Date; fin: Date | null; latitude: number; longitude: number }>(`
        SELECT CONVERT(varchar(40), s.id_evento) AS id, s.device_id AS deviceId, s.fecha_gps_utc AS inicio, f.fin,
          CONVERT(float, s.latitud) AS latitude, CONVERT(float, s.longitud) AS longitude
        FROM dbo.GPS_EventosMovil s
        OUTER APPLY (
          SELECT MIN(CASE WHEN x.tipo = 'STOP_END' THEN x.fin_utc ELSE x.fecha_gps_utc END) AS fin FROM dbo.GPS_EventosMovil x
          WHERE x.device_id = s.device_id AND ((x.tipo = 'STOP_END' AND x.inicio_utc = s.fecha_gps_utc)
            OR (x.tipo = 'STOP_START' AND x.fecha_gps_utc > s.fecha_gps_utc))
        ) f
        WHERE s.tipo = 'STOP_START' AND s.latitud IS NOT NULL AND s.longitud IS NOT NULL
          AND s.fecha_gps_utc >= DATEADD(second, -${PARADA_LARGA_MS / 1_000}, @from)
          AND s.fecha_gps_utc <= DATEADD(second, -${PARADA_LARGA_MS / 1_000}, @to);`),
      this.geofences.getActiveGeofences(), this.clientGeofences.list(), this.motivos(from, to),
    ]);
    return this.conCelular(celulares, recordset, 'deviceId').flatMap(([celular, { id, inicio, fin, latitude, longitude }]) => {
      const at = avisoDeParada(inicio.getTime(), fin?.getTime() ?? null, to.getTime());
      const punto = { latitude, longitude };
      if (at === null || isInsideSede(punto, sedes, BORDE_SEDE_M).inside
        || clientes.some(({ geometry }) => insideZone(geometry, punto))) return [];
      return [this.aviso(celular, `celular-detenido-${id}`, 'celular-detenido', new Date(at),
        { position: punto, stop: { from: inicio.toISOString(), to: fin?.toISOString() ?? null, reply: motivos.get(`${celular.deviceId}|${inicio.toISOString()}`) } })];
    });
  }

  /** Agrega a cada aviso la última lectura GPS del celular hasta ese momento (o hasta su último dato, si se calló). */
  private async conPosicion(avisos: FleetNotification[]): Promise<FleetNotification[]> {
    const faltan = avisos.filter(({ phone }) => phone && !phone.position).slice(0, 500);
    if (faltan.length === 0) return avisos;
    const consulta = sqlRequest(await this.database.pool, 30_000);
    const filas = faltan.map(({ unitId, at, kind, phone }, i) => {
      consulta.input(`u${i}`, sql.VarChar(40), unitId).input(`t${i}`, sql.DateTime2(3), new Date(kind === 'celular-sin-senal' && phone?.last ? phone.last : at));
      return `(${i}, @u${i}, @t${i})`;
    });
    const { recordset } = await consulta.query<{ i: number; latitude: number; longitude: number }>(`
      SELECT a.i, p.latitude, p.longitude FROM (VALUES ${filas.join(', ')}) a(i, unidad, momento)
      JOIN dbo.Vehiculos v ON CONVERT(varchar(40), v.id_unidad_proveedor) = a.unidad AND v.placa LIKE 'CEL-%'
      CROSS APPLY (SELECT TOP (1) CONVERT(float, x.latitud) AS latitude, CONVERT(float, x.longitud) AS longitude FROM dbo.GPS_Posiciones x
        WHERE x.id_vehiculo = v.id_vehiculo AND x.fecha_gps_utc <= a.momento AND x.fecha_gps_utc >= DATEADD(minute, -${POSICION_VIGENTE_MIN}, a.momento)
        ORDER BY x.fecha_gps_utc DESC) p;`);
    for (const { i, latitude, longitude } of recordset) faltan[i].phone!.position = { latitude, longitude };
    return avisos;
  }

  /** Lo que contestó el chofer en cada parada. La app manda la misma hora de inicio que en el evento. */
  private async motivos(from: Date, to: Date): Promise<Map<string, NonNullable<NonNullable<FleetNotification['phone']>['stop']>['reply']>> {
    const dia = (ms: number) => new Date(ms - 5 * 60 * 60_000).toISOString().slice(0, 10);
    try {
      const { stops } = await this.stops.list(dia(from.getTime() - PARADA_LARGA_MS), dia(to.getTime()));
      return new Map(stops.map(({ deviceId, startedAt, responseStatus, reason, notes, skipReason, foreignClient }) =>
        [`${deviceId}|${startedAt}`, { status: responseStatus, reason, notes, skipReason, foreignClient }]));
    } catch (error) {
      // Falta ejecutar 048_paradas_moviles.sql: el aviso sale sin motivo
      if ((error as { number?: number })?.number === 208) return new Map();
      throw error;
    }
  }

  /** Une cada fila con su celular; las de equipos retirados se descartan. */
  private conCelular<T>(celulares: Celular[], filas: T[], campo: keyof T & keyof Celular): Array<[Celular, T]> {
    const porClave = new Map(celulares.map((celular) => [String(celular[campo]), celular]));
    return filas.flatMap((fila) => { const celular = porClave.get(String(fila[campo])); return celular ? [[celular, fila] as [Celular, T]] : []; });
  }

  private async request(from: Date, to: Date): Promise<sql.Request> {
    return sqlRequest(await this.database.pool, 30_000).input('from', sql.DateTime2(3), from).input('to', sql.DateTime2(3), to);
  }
}
