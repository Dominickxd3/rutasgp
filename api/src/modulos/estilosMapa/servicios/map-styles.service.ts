import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { mergeStyles, toDbCategory, type MapStyleCategory } from '../utilidades/map-styles';

export interface MapStylesResponse {
  styles: Record<MapStyleCategory, string>;
  /** Existe dbo.GPS_EstilosMapa (script 030): los cambios se guardan para todos. */
  stored: boolean;
}

/** Colores por categoría de ubicación, compartidos por todos los usuarios (dbo.GPS_EstilosMapa). */
@Injectable()
export class MapStylesService {
  constructor(private readonly database: DatabaseService) {}

  async get(): Promise<MapStylesResponse> {
    const pool = await this.database.pool;
    if (!(await this.tableExists(pool))) return { styles: mergeStyles([]), stored: false };
    const rows = (await pool.request()
      .query<{ categoria: string; color: string }>('SELECT categoria, color FROM dbo.GPS_EstilosMapa;')).recordset;
    return { styles: mergeStyles(rows), stored: true };
  }

  async set(category: MapStyleCategory, color: string, user: string | null): Promise<MapStylesResponse> {
    const pool = await this.database.pool;
    if (!(await this.tableExists(pool))) {
      throw new ServiceUnavailableException('Todavía no se pueden cambiar los colores del mapa: falta que Sistemas active esta opción.');
    }
    await pool.request()
      .input('categoria', sql.VarChar(20), toDbCategory(category))
      .input('color', sql.Char(7), color)
      .input('usuario', sql.NVarChar(80), user)
      .query(`
        MERGE dbo.GPS_EstilosMapa WITH (HOLDLOCK) AS e
        USING (SELECT @categoria AS categoria) AS s ON e.categoria = s.categoria
        WHEN MATCHED THEN UPDATE SET color = @color, usuario = @usuario, fecha_modificacion_utc = sysutcdatetime()
        WHEN NOT MATCHED THEN INSERT (categoria, color, usuario) VALUES (@categoria, @color, @usuario);
      `);
    return this.get();
  }

  private async tableExists(pool: sql.ConnectionPool): Promise<boolean> {
    const row = (await pool.request()
      .query<{ ok: number }>("SELECT CASE WHEN OBJECT_ID(N'dbo.GPS_EstilosMapa', N'U') IS NULL THEN 0 ELSE 1 END AS ok;"))
      .recordset[0];
    return row?.ok === 1;
  }
}
