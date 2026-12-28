import { BadRequestException, ConflictException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { elegirDirecciones } from '../../geocercasClientes/utilidades/direccion-cliente';
import {
  ELEGIDOS, GUARDAR_ELEGIDO, lugaresDelDia, lugaresDePedidos, PUNTOS_DE_CLIENTES, TABLA_ELEGIDOS,
} from '../consultas/puntos-entrega.queries';
import type { FilaLugarErp, LugarPedido, PedidoLugar, PuntoCliente, PuntoResuelto } from '../tipos/punto-entrega.types';
import { resolverPunto } from '../utilidades/resolver-punto';

const enXml = (ids: number[]) => `<i>${ids.join('</i><i>')}</i>`;
const pedidoDe = (fila: FilaLugarErp): PedidoLugar => ({
  orderId: fila.id_pvt, clientId: fila.id_analit, localCode: fila.local?.trim() || null, clientLocals: fila.locales,
});

/** Une cada pedido con el punto de entrega aprobado en GP Comercial. De esa base y del ERP solo lee. */
@Injectable()
export class PuntosEntregaService {
  private readonly logger = new Logger(PuntosEntregaService.name);

  constructor(private readonly database: DatabaseService) {}

  /** `ready` en false: falta aplicar el script 049 y todavía no se puede elegir a mano. */
  async delDia(fecha: string): Promise<{ ready: boolean; places: LugarPedido[] }> {
    const [filas, ready] = await Promise.all([this.lugares(lugaresDelDia(fecha)), this.puedeElegir()]);
    const pedidos = filas.map(pedidoDe);
    const { puntos, resueltos } = await this.resolverTodo(pedidos);
    return { ready, places: filas.map((fila, i) => {
      const [lugar] = elegirDirecciones([{ origen: 'ENTREGA', direccion: fila.direccion, distrito: fila.distrito, provincia: null, departamento: null }]);
      return { ...pedidos[i], ...resueltos.get(fila.id_pvt)!, address: lugar?.direccion ?? null, district: lugar?.distrito ?? null,
        notes: fila.observacion, clientPoints: puntos.get(fila.id_analit ?? 0)?.length ?? 0 };
    }) };
  }

  async delCliente(clientId: number): Promise<PuntoCliente[]> {
    return (await this.puntos([clientId])).get(clientId) ?? [];
  }

  /** Para el celular: si no se pudo consultar, sigue con la dirección del ERP en vez de quedarse sin despacho. */
  async resolver(pedidos: PedidoLugar[]): Promise<Map<number, PuntoResuelto>> {
    try {
      return (await this.resolverTodo(pedidos)).resueltos;
    } catch (error) {
      this.logger.warn(`No se pudieron leer los puntos de entrega: ${error instanceof Error ? error.message : error}`);
      return new Map();
    }
  }

  async elegir(orders: number[], pointId: number | null, autor: string): Promise<void> {
    if (!(await this.puedeElegir())) {
      throw new ServiceUnavailableException('Todavía no se puede elegir el punto: falta activarlo en la base de datos.');
    }
    if (pointId !== null) {
      const filas = await this.lugares(lugaresDePedidos(orders));
      const clientes = new Set(filas.map(({ id_analit }) => id_analit));
      const [cliente] = clientes;
      if (filas.length !== orders.length || !cliente) throw new ConflictException('Algún pedido fue anulado o ya no existe. Actualice la lista.');
      if (clientes.size !== 1) throw new BadRequestException('Los pedidos deben ser del mismo cliente.');
      const punto = (await this.delCliente(cliente)).find(({ id }) => id === pointId);
      if (!punto || punto.status !== 'VALIDADO') throw new ConflictException('Ese punto ya no está aprobado para este cliente. Elija otro.');
    }
    await sqlRequest(await this.database.pool, 10_000)
      .input('pedidos', sql.NVarChar(sql.MAX), enXml(orders)).input('punto', sql.Int, pointId).input('autor', sql.NVarChar(128), autor)
      .query(GUARDAR_ELEGIDO);
  }

  private async resolverTodo(pedidos: PedidoLugar[]) {
    const clientes = [...new Set(pedidos.flatMap(({ clientId }) => clientId ?? []))];
    const [puntos, elegidos] = await Promise.all([this.puntos(clientes), this.elegidos(pedidos.map(({ orderId }) => orderId))]);
    return { puntos, resueltos: new Map(pedidos.map((pedido) =>
      [pedido.orderId, resolverPunto(pedido, puntos.get(pedido.clientId ?? 0) ?? [], elegidos.get(pedido.orderId))])) };
  }

  protected async lugares(consulta: string): Promise<FilaLugarErp[]> {
    return (await sqlRequest(await this.database.pool, 20_000).query<FilaLugarErp>(consulta)).recordset;
  }

  protected async puntos(clientes: number[]): Promise<Map<number, PuntoCliente[]>> {
    const porCliente = new Map<number, PuntoCliente[]>();
    if (!clientes.length) return porCliente;
    const { recordset } = await sqlRequest(await this.database.pool, 8_000)
      .input('clientes', sql.NVarChar(sql.MAX), enXml(clientes)).query<PuntoCliente>(PUNTOS_DE_CLIENTES);
    for (const punto of recordset) porCliente.set(punto.clientId, [...(porCliente.get(punto.clientId) ?? []), punto]);
    return porCliente;
  }

  protected async puedeElegir(): Promise<boolean> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).query<{ lista: number }>(TABLA_ELEGIDOS);
    return recordset[0]?.lista === 1;
  }

  protected async elegidos(pedidos: number[]): Promise<Map<number, number>> {
    if (!pedidos.length || !(await this.puedeElegir())) return new Map();
    const { recordset } = await sqlRequest(await this.database.pool, 5_000)
      .input('pedidos', sql.NVarChar(sql.MAX), enXml(pedidos)).query<{ pedido: number; punto: number }>(ELEGIDOS);
    return new Map(recordset.map(({ pedido, punto }) => [pedido, punto]));
  }
}
