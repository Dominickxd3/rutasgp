import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { BUSCAR_CIERRE, GENERAR_ORDENES, LEER_ORDENES, ORDENES_LISTAS, REABRIR_ORDEN } from '../consultas/orden-camion.queries';
import type { CamionPorConfirmar, OrdenCamion } from '../tipos/programacion.types';
import { camionesXml, numeroDeOrden } from '../utilidades/orden-camion';
import { leerFecha } from '../validaciones/programacion.validation';

interface FilaOrden { id_despacho: number; anio: number; correlativo: number; id_vehiculo: number; id_salida: number; creada_por: string; creada_utc: Date }

/** Cada salida de camión tiene su propia orden, y queda cerrada con sus pedidos hasta que alguien la reabra. */
@Injectable()
export class OrdenCamionService {
  constructor(private readonly database: DatabaseService) {}

  async listas(): Promise<boolean> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).query<{ listas: number }>(ORDENES_LISTAS);
    return recordset[0]?.listas === 1;
  }

  async leer(date: string): Promise<OrdenCamion[]> {
    const result = await (await this.peticion(date)).query(LEER_ORDENES);
    const [ordenes, pedidos] = result.recordsets as unknown as [FilaOrden[], Array<{ id_despacho: number; id_pedido_erp: number }>];
    return ordenes.map((orden) => ({
      id: orden.id_despacho, number: numeroDeOrden(orden.anio, orden.correlativo),
      vehicleId: orden.id_vehiculo, departureId: orden.id_salida, confirmedBy: orden.creada_por, confirmedAt: orden.creada_utc.toISOString(),
      orderIds: pedidos.filter(({ id_despacho: id }) => id === orden.id_despacho).map(({ id_pedido_erp: id }) => id),
    }));
  }

  async generar(date: string, camiones: CamionPorConfirmar[], usuario: string): Promise<{ numbers: string[] }> {
    await this.exigirTablas();
    try {
      const { recordset } = await (await this.peticion(date)).input('usuario', sql.NVarChar(128), usuario.slice(0, 128))
        .input('camiones', sql.Xml, camionesXml(camiones)).query<{ anio: number; correlativo: number }>(GENERAR_ORDENES);
      return { numbers: recordset.map(({ anio, correlativo }) => numeroDeOrden(anio, correlativo)) };
    } catch (error) {
      const number = (error as { number?: number }).number ?? 0;
      if (number === 50945) throw new ConflictException('Los pedidos de un camión cambiaron. Revise y vuelva a intentar.');
      if ([50942, 50944, 2601, 2627, 1205].includes(number)) {
        throw new ConflictException('Otra persona ya cambió una de estas salidas o le generó su orden. Revise y vuelva a intentar.');
      }
      throw error;
    }
  }

  async reabrir(id: number, usuario: string): Promise<void> {
    await this.exigirTablas();
    const { recordset } = await sqlRequest(await this.database.pool, 15_000).input('id', sql.Int, id)
      .input('usuario', sql.NVarChar(128), usuario.slice(0, 128)).query<{ reabiertas: number }>(REABRIR_ORDEN);
    if (!recordset[0]?.reabiertas) throw new ConflictException('Esa salida ya estaba abierta.');
  }

  /**
   * Antes de cargar, mover o retirar pedidos. `vehiculo` null = solo se retiran.
   * shortcut: se comprueba justo antes de guardar, no en la misma transacción (el guardado consulta el ERP); si
   * coinciden en ese instante, el pedido queda en el camión pero fuera de su orden, y Despacho lo avisa.
   */
  async exigirAbierto(date: unknown, vehiculo: number | null, pedidos: number[]): Promise<void> {
    if (!(await this.listas())) return;
    const { recordsets } = await (await this.peticion(leerFecha(date))).input('vehiculo', sql.Int, vehiculo)
      .input('pedidos', sql.Xml, `<pedidos>${pedidos.map((id) => `<id>${id}</id>`).join('')}</pedidos>`).query(BUSCAR_CIERRE);
    const [[conOrden], [cerrado]] = recordsets as unknown as [Array<{ placa: string }>, Array<{ placa: string }>];
    if (conOrden) throw new ConflictException(`Esos pedidos ya van en la orden de despacho de ${conOrden.placa}. Para cambiarlos, un administrador debe reabrir su salida en Despacho.`);
    if (cerrado) throw new ConflictException(`${cerrado.placa} ya tiene su orden de despacho y no acepta más pedidos. Prográmele otro viaje o pida a un administrador que reabra su salida.`);
  }

  private async peticion(date: string): Promise<sql.Request> {
    return sqlRequest(await this.database.pool, 15_000).input('fecha', sql.Date, new Date(`${date}T00:00:00Z`));
  }

  private async exigirTablas(): Promise<void> {
    if (!(await this.listas())) throw new ServiceUnavailableException('Las órdenes de despacho todavía no están activadas en la base.');
  }
}
