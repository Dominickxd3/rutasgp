import { Injectable, Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';
import { PuntosEntregaService } from '../../puntosEntrega/puntos-entrega.module';
import { TrasbordosService } from '../../trasbordos/trasbordos.module';
import { ORDENES_LISTAS } from '../../programacionDespacho/consultas/orden-camion.queries';
import { TABLAS_LISTAS } from '../../programacionDespacho/consultas/programacion.queries';
import {
  armarDespacho, elegirDia, enLima, pedidosQuery, viajeActual, type Cierre, type DespachoCelular, type FilaPedido, type SalidaConfirmada,
} from '../utilidades/despacho-celular';

/** Los celulares preguntan cada pocos segundos: el detalle del pedido no se vuelve a pedir al ERP en cada consulta. */
const DETALLE_MS = 5 * 60_000;

/** Lo que la web puso en el camión de un celular. Solo lee. */
@Injectable()
export class DespachoCelularService {
  private readonly logger = new Logger(DespachoCelularService.name);
  private readonly detalles = new Map<number, { filas: FilaPedido[]; leido: number }>();

  constructor(private readonly database: DatabaseService, private readonly puntos: PuntosEntregaService,
    private readonly trasbordos: TrasbordosService) {}

  /** null = el camión no tiene orden de despacho; undefined = no se pudo consultar y el celular conserva el que tenía. */
  async leer(idVehiculo: number, ubicaciones: ClientGeofence[], ahora = new Date()): Promise<DespachoCelular | null | undefined> {
    try {
      const salidas = await this.salidas(idVehiculo, ahora);
      const dia = elegirDia(salidas, ahora);
      const viaje = dia && viajeActual(salidas, dia, ahora);
      if (!viaje) return null;
      const [pesos, deLaOrden] = await Promise.all([this.carga(idVehiculo), this.pedidosDeLaOrden(viaje.despacho).then((lista) => new Set(lista))]);
      const aBordo = [...pesos.keys()].filter((id) => deLaOrden.has(id));
      const trasbordos = await this.trasbordos.delCamion(idVehiculo, aBordo);
      // Los que ya recibió el cliente o la agencia terminaron ahí
      const ids = aBordo.filter((id) => !trasbordos.entregados.has(id));
      const filas = await this.pedidos(ids, ahora.getTime());
      const cierres = ids.length ? await this.cierres(ids) : [];
      // Fuera de la caché del ERP: si en la web se cambia el punto, el celular lo recibe en su siguiente consulta
      const puntos = await this.puntos.resolver([...new Map(filas.map((f) => [f.id_pvt, {
        orderId: f.id_pvt, clientId: f.id_analit, localCode: f.local?.trim() || null, clientLocals: f.locales ?? 0,
      }])).values()]);
      return armarDespacho(idVehiculo, dia, viaje, deLaOrden, filas, pesos, ubicaciones, cierres, puntos, trasbordos);
    } catch (error) {
      this.logger.warn(`No se pudo leer el despacho del camión ${idVehiculo}: ${error instanceof Error ? error.message : error}`);
      return undefined;
    }
  }

  /** Solo las salidas que ya tienen su orden de despacho vigente; al reabrirla dejan de enviarse. */
  protected async salidas(idVehiculo: number, ahora: Date): Promise<SalidaConfirmada[]> {
    const pool = await this.database.pool;
    const [{ recordset: [tablas] }, { recordset: [ordenes] }] = await Promise.all([
      sqlRequest(pool, 5_000).query<{ listas: number; retorno: number }>(TABLAS_LISTAS),
      sqlRequest(pool, 5_000).query<{ listas: number }>(ORDENES_LISTAS),
    ]);
    if (tablas?.listas !== 1 || ordenes?.listas !== 1) return [];
    const { hoy, ayer } = enLima(ahora);
    const { recordset } = await sqlRequest(pool, 5_000)
      .input('vehiculo', sql.Int, idVehiculo)
      .input('hoy', sql.Date, new Date(`${hoy}T00:00:00Z`)).input('ayer', sql.Date, new Date(`${ayer}T00:00:00Z`))
      .query<SalidaConfirmada>(`
        SELECT o.id_despacho AS despacho, o.anio, o.correlativo, CONVERT(char(10), o.fecha_despacho, 23) AS fecha, CONVERT(char(5), s.hora_programada, 108) AS hora,
          ${tablas.retorno === 1 ? 'CONVERT(char(5), s.hora_retorno, 108)' : 'CONVERT(char(5), NULL)'} AS retorno, s.chofer, s.auxiliar
        FROM dbo.Distribucion_SalidaProgramada s
        JOIN dbo.Distribucion_Despacho o ON o.id_salida = s.id_salida AND o.vigente = 1
        WHERE s.id_vehiculo = @vehiculo AND s.vigente = 1 AND o.fecha_despacho IN (@hoy, @ayer);`);
    return recordset;
  }

  protected async pedidosDeLaOrden(idDespacho: number): Promise<number[]> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).input('despacho', sql.Int, idDespacho)
      .query<{ id: number }>('SELECT id_pedido_erp AS id FROM dbo.Distribucion_DespachoPedido WHERE id_despacho = @despacho AND vigente = 1;');
    return recordset.map(({ id }) => id);
  }

  protected async carga(idVehiculo: number): Promise<Map<number, number>> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).input('vehiculo', sql.Int, idVehiculo)
      .query<{ id: number; peso: number | null }>(`
        SELECT id_pedido_erp AS id, CONVERT(float, peso_confirmado) AS peso FROM dbo.Distribucion_CargaPedido WHERE id_vehiculo = @vehiculo;`);
    return new Map(recordset.map(({ id, peso }) => [id, peso ?? 0]));
  }

  /** Resultado de cada pedido ya cerrado desde un celular. SQL Server 2014 no lee JSON: se abre aquí. */
  protected async cierres(ids: number[]): Promise<Cierre[]> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000)
      .input('ids', sql.NVarChar(sql.MAX), `<i>${ids.join('</i><i>')}</i>`)
      .query<{ payload: string }>(`
        DECLARE @x xml = @ids;
        SELECT e.datos_json AS payload FROM dbo.GPS_EntregasMoviles e
        WHERE e.destino_id IN (SELECT N'ped-' + n.value('.', 'nvarchar(12)') FROM @x.nodes('/i') t(n));`);
    return recordset.map(({ payload }) => JSON.parse(payload) as Cierre);
  }

  /** Número y cliente de cada pedido, para nombrar las entregas. */
  async resumir(ids: number[]): Promise<Map<number, { numero: string; cliente: string; clienteId: number | null }>> {
    const filas = await this.pedidos([...new Set(ids)], Date.now());
    return new Map(filas.map((f) => [f.id_pvt, {
      numero: f.numero?.trim() || String(f.id_pvt), cliente: f.cliente?.trim() || 'Cliente sin nombre', clienteId: f.id_analit,
    }]));
  }

  private async pedidos(ids: number[], ahora: number): Promise<FilaPedido[]> {
    for (const [id, { leido }] of this.detalles) if (ahora - leido > 24 * 60 * 60_000) this.detalles.delete(id);
    const faltan = ids.filter((id) => ahora - (this.detalles.get(id)?.leido ?? 0) > DETALLE_MS);
    try {
      for (let i = 0; i < faltan.length; i += 100) {
        const grupo = faltan.slice(i, i + 100);
        const filas = await this.consultarErp(grupo);
        for (const id of grupo) this.detalles.set(id, { filas: filas.filter((f) => f.id_pvt === id), leido: ahora });
      }
    } catch (error) {
      // El ERP no respondió: sirve lo ya leído, salvo que falte algún pedido
      if (ids.some((id) => !this.detalles.has(id))) throw error;
    }
    return ids.flatMap((id) => this.detalles.get(id)?.filas ?? []);
  }

  protected async consultarErp(ids: number[]): Promise<FilaPedido[]> {
    return (await sqlRequest(await this.database.pool, 12_000).query<FilaPedido>(pedidosQuery(ids))).recordset;
  }
}
