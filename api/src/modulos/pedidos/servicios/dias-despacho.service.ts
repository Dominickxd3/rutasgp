import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { enErp } from '../consultas/erp-remoto';

export interface DiaConPedidos { date: string; orders: number; weighed: number }

/** Cuántos pedidos tiene cada día en el ERP, y si la base deja asignarlos antes de pesarlos. */
@Injectable()
export class DiasDespachoService {
  constructor(private readonly database: DatabaseService) {}

  /** `from` y `until` (sin incluir) llegan validados por `orderRange`: solo dígitos. */
  async leer({ from, until }: { from: string; until: string }): Promise<DiaConPedidos[]> {
    const remota = 'SELECT fecha,COUNT(*) AS pedidos,SUM(pesado) AS pesados FROM (' +
      'SELECT p.pvt_fecreg AS fecha,CASE WHEN EXISTS (SELECT 1 FROM dbGP_2024_GP.dbo.FA001021 d ' +
      'JOIN dbGP_2024_GP.dbo.FA001022 w ON w.id_pvtdet=d.id_pvtdet WHERE d.id_pvt=p.id_pvt AND w.Pes_Neto>0) THEN 1 ELSE 0 END AS pesado ' +
      "FROM dbGP_2024_GP.dbo.FA001020 p WHERE p.emp_codigo='003' AND p.st_anulado='0' " +
      `AND p.pvt_fecreg>='${from}' AND p.pvt_fecreg<'${until}') x GROUP BY fecha`;
    const { recordset } = await sqlRequest(await this.database.pool, 30_000).query<{ fecha: string; pedidos: number; pesados: number }>(
      `SELECT RTRIM(fecha) AS fecha,pedidos,pesados FROM ${enErp(remota)} ORDER BY fecha;`);
    return recordset.map(({ fecha, pedidos, pesados }) => ({
      date: `${fecha.slice(0, 4)}-${fecha.slice(4, 6)}-${fecha.slice(6, 8)}`, orders: pedidos, weighed: pesados,
    }));
  }

  /** Falso hasta aplicar el script 046. */
  async permiteSinPeso(): Promise<boolean> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM sys.parameters WHERE object_id=OBJECT_ID('dbo.sp_RegistrarCargaPedidos') AND name='@PermitirSinPeso';");
    return recordset[0]?.n === 1;
  }
}
