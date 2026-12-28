import { Injectable, Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { ConsultaService } from '../../checklist/checklist.module';
import { CargasSinOrdenService } from '../../programacionDespacho/programacion-despacho.module';
import { TrasbordosService } from '../../trasbordos/trasbordos.module';
import type { FleetNotification } from '../tipos/notification.types';
import { CelularesService } from './celulares.service';
import { checklistNotification } from '../utilidades/checklist-notification';
import { collectorOutages, SIGNAL_LOST_MS, signalChanges } from '../utilidades/signal-gaps';

const CACHE_MS = 20_000;
const CACHE_ENTRIES = 20;

interface Truck { vehicleId: number; unitId: string; plate: string }

/**
 * Historial de novedades de los camiones. No guarda nada aparte: las salidas y retornos ya
 * están en GPS_GeocercaEventos y los cortes de señal se leen de las posiciones, que no se borran.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly cache = new Map<string, { expiresAt: number; result: Promise<FleetNotification[]> }>();

  constructor(private readonly database: DatabaseService, private readonly inspecciones: ConsultaService,
    private readonly celulares: CelularesService, private readonly sinOrden: CargasSinOrdenService,
    private readonly trasbordos: TrasbordosService) {}

  list(from: Date, to: Date): Promise<FleetNotification[]> {
    const key = `${from.getTime()}|${Math.floor(to.getTime() / CACHE_MS)}`;
    const known = this.cache.get(key);
    if (known && known.expiresAt > Date.now()) return known.result;
    const entry = { expiresAt: Date.now() + CACHE_MS, result: this.read(from, to) };
    this.cache.set(key, entry);
    entry.result.catch(() => { if (this.cache.get(key) === entry) this.cache.delete(key); });
    if (this.cache.size > CACHE_ENTRIES) this.cache.delete(this.cache.keys().next().value!);
    return entry.result;
  }

  private async read(from: Date, to: Date): Promise<FleetNotification[]> {
    const [movements, signal, cancelled, checklists, phones, loads, transfers] = await Promise.all([
      this.movements(from, to), this.signal(from, to), this.cancelledOrders(from, to),
      this.opcional('checklist', async () => (await this.inspecciones.recibidas(from, to)).map(checklistNotification)),
      this.opcional('celulares', () => this.celulares.list(from, to)),
      this.opcional('cargas sin orden', () => this.loadsWithoutOrder(from, to)),
      this.opcional('trasbordos', () => this.transfers(from, to))]);
    return [...movements, ...signal, ...cancelled, ...checklists, ...phones, ...loads, ...transfers].sort((a, b) => b.at.localeCompare(a.at));
  }

  /** Una falla aquí no deja sin avisos de los camiones. */
  private async opcional(origen: string, leer: () => Promise<FleetNotification[]>): Promise<FleetNotification[]> {
    try {
      return await leer();
    } catch (error) {
      this.logger.warn(`Sin avisos de ${origen}: ${error instanceof Error ? error.message : 'error desconocido'}`);
      return [];
    }
  }

  private async loadsWithoutOrder(from: Date, to: Date): Promise<FleetNotification[]> {
    return (await this.sinOrden.listar(from, to)).map(({ vehicleId, unitId, plate, since, orders, status, orderedAt, at }) => ({
      id: `sin-orden-${vehicleId}-${since.getTime()}`, kind: 'sin-orden', unitId, plate, sede: null, at: at.toISOString(),
      load: { since: since.toISOString(), orders, status, orderedAt: orderedAt?.toISOString() ?? null } }));
  }

  private async transfers(from: Date, to: Date): Promise<FleetNotification[]> {
    return (await this.trasbordos.avisos(from, to)).map(({ kind, key, unitId, plate, at, to: receiver, orders, status, resolvedAt }) => ({
      id: `${kind}-${key}`, kind, unitId, plate, sede: null, at: at.toISOString(), transfer: { to: receiver, orders, status, resolvedAt: resolvedAt?.toISOString() ?? null } }));
  }

  /** Pedidos anulados en el ERP que salieron de su camión. */
  private async cancelledOrders(from: Date, to: Date): Promise<FleetNotification[]> {
    const { recordset } = await (await this.request(from, to)).query<{ id: number; number: string; unitId: string; plate: string; at: Date }>(`
      SELECT a.id_pedido_erp AS id, RTRIM(a.numero) AS number, CONVERT(varchar(40), v.id_unidad_proveedor) AS unitId,
        RTRIM(v.placa) AS plate, a.fecha_deteccion_utc AS at
      FROM dbo.Distribucion_PedidoAnulado a
      JOIN dbo.Vehiculos v ON v.id_vehiculo = a.id_vehiculo_anterior
      WHERE a.fecha_deteccion_utc >= @from AND a.fecha_deteccion_utc <= @to;
    `);
    return recordset.map((row) => ({ id: `pedido-anulado-${row.id}-${row.at.getTime()}`, kind: 'pedido-anulado',
      unitId: row.unitId, plate: row.plate, sede: null, at: row.at.toISOString(), order: { number: row.number } }));
  }

  private async movements(from: Date, to: Date): Promise<FleetNotification[]> {
    // `corrected`: un GPS con el reloj adelantado vale por la hora en que se recibió
    const { recordset } = await (await this.request(from, to)).query<Truck & { id: number; type: string; sede: string; at: Date }>(`
      SELECT * FROM (
        SELECT e.id_evento AS id, e.id_vehiculo AS vehicleId, CONVERT(varchar(40), v.id_unidad_proveedor) AS unitId,
          RTRIM(v.placa) AS plate, e.tipo_evento AS type, s.nombre AS sede,
          CASE WHEN p.fecha_recepcion_utc < DATEADD(minute, -10, e.fecha_gps_utc)
            THEN p.fecha_recepcion_utc ELSE e.fecha_gps_utc END AS at
        FROM dbo.GPS_GeocercaEventos e
        JOIN dbo.Vehiculos v ON v.id_vehiculo = e.id_vehiculo
        JOIN dbo.GPS_Sedes s ON s.id_sede = e.id_sede
        LEFT JOIN dbo.GPS_Posiciones p ON p.id_posicion = e.id_posicion
        WHERE e.estado <> 'DESCARTADO' AND v.placa NOT LIKE 'CEL-%'
          AND e.fecha_gps_utc >= @from AND e.fecha_gps_utc <= DATEADD(hour, 14, @to)
      ) corrected
      WHERE at >= @from AND at <= @to;
    `);
    return recordset.map((row) => ({
      id: `evento-${row.id}`, kind: row.type === 'SALIDA' ? 'salida' : 'retorno',
      unitId: row.unitId, plate: row.plate, sede: row.sede, at: row.at.toISOString(),
    }));
  }

  private async signal(from: Date, to: Date): Promise<FleetNotification[]> {
    const [gaps, collections] = await Promise.all([
      // Lecturas del periodo y la última anterior de cada camión, para ver también el silencio que ya venía
      (await this.request(from, to)).query<Truck & { last: Date; next: Date | null }>(`
        WITH readings AS (
          SELECT p.id_vehiculo, p.estado_motor, p.velocidad_kmh,
            CASE WHEN p.fecha_recepcion_utc < DATEADD(minute, -10, p.fecha_gps_utc)
              THEN p.fecha_recepcion_utc ELSE p.fecha_gps_utc END AS at
          FROM dbo.GPS_Posiciones p
          WHERE p.fecha_gps_utc >= @from AND p.fecha_gps_utc <= DATEADD(hour, 14, @to)
          UNION ALL
          SELECT v.id_vehiculo, b.estado_motor, b.velocidad_kmh, b.fecha_gps_utc
          FROM dbo.Vehiculos v
          CROSS APPLY (
            SELECT TOP (1) p.estado_motor, p.velocidad_kmh, p.fecha_gps_utc
            FROM dbo.GPS_Posiciones p
            WHERE p.id_vehiculo = v.id_vehiculo AND p.fecha_gps_utc < @from
            ORDER BY p.fecha_gps_utc DESC
          ) b
        ), pairs AS (
          SELECT id_vehiculo, estado_motor, velocidad_kmh, at AS last,
            LEAD(at) OVER (PARTITION BY id_vehiculo ORDER BY at) AS next
          FROM readings WHERE at <= @to
        )
        SELECT g.id_vehiculo AS vehicleId, CONVERT(varchar(40), v.id_unidad_proveedor) AS unitId,
          RTRIM(v.placa) AS plate, g.last, g.next
        FROM pairs g
        JOIN dbo.Vehiculos v ON v.id_vehiculo = g.id_vehiculo
        WHERE v.placa NOT LIKE 'CEL-%'
          -- Con el motor apagado el GPS calla por horas: eso no es perder la señal
          AND (g.estado_motor = 'Encendido' OR g.velocidad_kmh > 0)
          AND DATEDIFF(second, g.last, ISNULL(g.next, @to)) >= ${SIGNAL_LOST_MS / 1_000};
      `),
      (await this.request(from, to)).query<{ at: Date }>(`
        SELECT fecha_inicio_utc AS at FROM dbo.GPS_Recolecciones
        WHERE estado = 'COMPLETADO' AND fecha_inicio_utc >= DATEADD(minute, -45, @from) AND fecha_inicio_utc <= @to;
      `),
    ]);
    const start = from.getTime();
    const end = to.getTime();
    const outages = collectorOutages(collections.recordset.map(({ at }) => at.getTime()), start - 45 * 60_000, end);
    return gaps.recordset.flatMap((row) =>
      signalChanges({ last: row.last.getTime(), next: row.next?.getTime() ?? null }, outages, start, end).map(({ kind, at }) => ({
        id: `${kind}-${row.vehicleId}-${row.last.getTime()}`, kind, unitId: row.unitId, plate: row.plate, sede: null,
        at: new Date(at).toISOString(),
      })));
  }

  private async request(from: Date, to: Date): Promise<sql.Request> {
    return sqlRequest(await this.database.pool, 30_000)
      .input('from', sql.DateTime2(3), from)
      .input('to', sql.DateTime2(3), to);
  }
}
