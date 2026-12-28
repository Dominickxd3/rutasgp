import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import type { CambioClave, Consumo, Registro, Servicio } from '../tipos/consumo.types';
import { diaGoogle, renuevaEn } from '../utilidades/dia-google';
import { resumir } from '../utilidades/resumir';
import { ClaveMapaService } from './clave-mapa.service';

const DIAS = 31;

@Injectable()
export class ConsumoMapasService {
  constructor(private readonly database: DatabaseService, private readonly clave: ClaveMapaService) {}

  /** Sin el script 050 no se guarda nada: contar nunca debe estorbar a quien usa el mapa. */
  async sumar(servicio: Servicio, rechazada: boolean): Promise<void> {
    if (!(await this.listo())) return;
    await sqlRequest(await this.database.pool, 5_000)
      .input('dia', sql.VarChar(10), diaGoogle(new Date())).input('servicio', sql.VarChar(12), servicio)
      .input('consultas', sql.Int, rechazada ? 0 : 1).input('rechazadas', sql.Int, rechazada ? 1 : 0).query(`
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        UPDATE dbo.Mapas_ConsumoGoogle WITH (UPDLOCK, SERIALIZABLE) SET consultas = consultas + @consultas, rechazadas = rechazadas + @rechazadas
        WHERE dia = CONVERT(date, @dia, 23) AND servicio = @servicio;
        IF @@ROWCOUNT = 0
          INSERT dbo.Mapas_ConsumoGoogle (dia, servicio, consultas, rechazadas) VALUES (CONVERT(date, @dia, 23), @servicio, @consultas, @rechazadas);
        COMMIT;`);
  }

  async resumen(): Promise<Consumo> {
    const ahora = new Date();
    const [ready, endsWith] = await Promise.all([this.listo(), this.clave.terminaEn()]);
    const [registros, lastChange] = ready
      ? await Promise.all([this.desde(diaGoogle(new Date(ahora.getTime() - (DIAS - 1) * 86_400_000))), this.ultimoCambio()]) : [[], null];
    return { ready, renewsAt: renuevaEn(ahora).toISOString(), ...resumir(registros, diaGoogle(ahora)), key: { endsWith, lastChange } };
  }

  async cambiarClave(clave: string, autor: string): Promise<void> {
    if (!(await this.listo())) throw new ServiceUnavailableException('Falta ejecutar en la base el script 050_consumo_google.sql.');
    await this.clave.guardar(clave, async () => {
      await sqlRequest(await this.database.pool, 5_000)
        .input('fin', sql.Char(4), clave.slice(-4)).input('autor', sql.NVarChar(150), autor.slice(0, 150))
        .query('INSERT dbo.Mapas_CambioClave (termina_en, cambiado_por) VALUES (@fin, @autor);');
    });
  }

  private async listo(): Promise<boolean> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).query<{ listo: number }>(
      "SELECT CASE WHEN OBJECT_ID('dbo.Mapas_ConsumoGoogle','U') IS NULL OR OBJECT_ID('dbo.Mapas_CambioClave','U') IS NULL THEN 0 ELSE 1 END AS listo;");
    return recordset[0]?.listo === 1;
  }

  private async desde(dia: string): Promise<Registro[]> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).input('dia', sql.VarChar(10), dia).query<Registro>(`
      SELECT CONVERT(varchar(10), dia, 23) AS dia, servicio, consultas, rechazadas
      FROM dbo.Mapas_ConsumoGoogle WHERE dia >= CONVERT(date, @dia, 23) ORDER BY dia DESC;`);
    return recordset;
  }

  private async ultimoCambio(): Promise<CambioClave | null> {
    const { recordset: [uno] } = await sqlRequest(await this.database.pool, 5_000).query<{ termina_en: string; cambiado_por: string; cambiado_utc: Date }>(
      'SELECT TOP (1) termina_en, cambiado_por, cambiado_utc FROM dbo.Mapas_CambioClave ORDER BY id_cambio DESC;');
    return uno ? { endsWith: uno.termina_en, by: uno.cambiado_por, at: new Date(uno.cambiado_utc).toISOString() } : null;
  }
}
