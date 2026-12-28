import { Injectable } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { CARGAS_SIN_ORDEN, ESPERA_MIN } from '../consultas/cargas-sin-orden.queries';
import { ORDENES_LISTAS } from '../consultas/orden-camion.queries';
import { agruparSinOrden, type CamionSinOrden, type FilaSinOrden } from '../utilidades/cargas-sin-orden';

/** Camiones que cumplieron la espera con pedidos y sin orden de despacho. Solo lee. */
@Injectable()
export class CargasSinOrdenService {
  constructor(private readonly database: DatabaseService) {}

  /** `at` es cuando se cumplió la espera: la hora del aviso. */
  async listar(from: Date, to: Date): Promise<Array<CamionSinOrden & { at: Date }>> {
    const pool = await this.database.pool;
    const { recordset: [tablas] } = await sqlRequest(pool, 5_000).query<{ listas: number }>(ORDENES_LISTAS);
    if (tablas?.listas !== 1) return [];
    const { recordset } = await sqlRequest(pool, 10_000).input('from', sql.DateTime2(3), from).input('to', sql.DateTime2(3), to)
      .query<FilaSinOrden>(CARGAS_SIN_ORDEN);
    return agruparSinOrden(recordset).map((camion) => ({ ...camion, at: new Date(camion.since.getTime() + ESPERA_MIN * 60_000) }))
      .filter(({ at }) => at >= from && at <= to);
  }
}
