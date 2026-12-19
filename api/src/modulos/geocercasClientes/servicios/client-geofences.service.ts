import { Injectable, Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type { ClientGeofence, ClientGeofenceGeometry, ClientGeofenceInput } from '../validaciones/client-geofences.validation';

interface Row {
  id_geocerca: string;
  id_cliente_erp: number | null;
  nombre: string;
  color: string | null;
  geometria_json: string;
  fecha_modificacion_utc: Date;
}

@Injectable()
export class ClientGeofencesService {
  private readonly logger = new Logger(ClientGeofencesService.name);

  constructor(private readonly database: DatabaseService) {}

  /** Geocercas de clientes activas (las comparten todos los usuarios y los celulares). */
  async list(): Promise<ClientGeofence[]> {
    const pool = await this.database.pool;
    const rows = (await pool.request().query<Row>(`
      SELECT id_geocerca, id_cliente_erp, nombre, color, geometria_json, fecha_modificacion_utc
      FROM dbo.GPS_GeocercasCliente WHERE activo = 1 ORDER BY nombre;
    `)).recordset;
    return rows.flatMap((row) => {
      try {
        return [{
          id: row.id_geocerca,
          name: row.nombre,
          color: row.color,
          clienteId: row.id_cliente_erp === null ? null : Number(row.id_cliente_erp),
          geometry: JSON.parse(row.geometria_json) as ClientGeofenceGeometry,
          updatedAt: new Date(row.fecha_modificacion_utc).toISOString(),
        }];
      } catch {
        this.logger.warn(`Geocerca de cliente ${row.id_geocerca} con geometría inválida; se omite.`);
        return [];
      }
    });
  }

  async upsert(id: string, input: ClientGeofenceInput): Promise<void> {
    const pool = await this.database.pool;
    await pool.request()
      .input('id', sql.VarChar(64), id)
      .input('clienteId', sql.Int, input.clienteId)
      .input('nombre', sql.NVarChar(150), input.name)
      .input('color', sql.VarChar(9), input.color)
      .input('forma', sql.VarChar(10), input.geometry.shape === 'circle' ? 'CIRCULO' : 'POLIGONO')
      .input('geometria', sql.NVarChar(sql.MAX), JSON.stringify(input.geometry))
      .query(`
        MERGE dbo.GPS_GeocercasCliente WITH (HOLDLOCK) AS g
        USING (SELECT @id AS id_geocerca) AS s ON g.id_geocerca = s.id_geocerca
        WHEN MATCHED THEN UPDATE SET
          id_cliente_erp = @clienteId, nombre = @nombre, color = @color, tipo_forma = @forma,
          geometria_json = @geometria, activo = 1, fecha_modificacion_utc = sysutcdatetime()
        WHEN NOT MATCHED THEN INSERT (id_geocerca, id_cliente_erp, nombre, color, tipo_forma, geometria_json)
          VALUES (@id, @clienteId, @nombre, @color, @forma, @geometria);
      `);
  }

  /** Se desactiva (no se borra) para conservar la trazabilidad de paradas pasadas. */
  async remove(id: string): Promise<void> {
    const pool = await this.database.pool;
    await pool.request()
      .input('id', sql.VarChar(64), id)
      .query(`UPDATE dbo.GPS_GeocercasCliente
              SET activo = 0, fecha_modificacion_utc = sysutcdatetime() WHERE id_geocerca = @id;`);
  }

  /** Busca clientes en la copia local del ERP (dbo.ERP_Clientes, solo lectura). */
  async searchCustomers(query: string): Promise<Array<{ id: number; name: string }>> {
    const term = query.trim();
    const pool = await this.database.pool;
    const numeric = /^\d{1,9}$/.test(term) ? Number(term) : null;
    const rows = (await pool.request()
      .input('like', sql.NVarChar(160), `%${term.replace(/[%_[]/g, (c) => `[${c}]`)}%`)
      .input('id', sql.Int, numeric)
      .query<{ id_cliente_erp: number; nombre: string }>(`
        SELECT TOP (25) id_cliente_erp, RTRIM(nombre) AS nombre
        FROM dbo.ERP_Clientes
        WHERE nombre IS NOT NULL AND (nombre LIKE @like OR id_cliente_erp = @id)
        ORDER BY nombre;
      `)).recordset;
    return rows.map((row) => ({ id: Number(row.id_cliente_erp), name: row.nombre }));
  }
}
