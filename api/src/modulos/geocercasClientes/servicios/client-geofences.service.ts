import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type {
  ClientGeofence, ClientGeofenceGeometry, ClientGeofenceInput, LocationKind,
} from '../validaciones/client-geofences.validation';
import { LocationAuditService } from './location-audit.service';
import { LocationSchemaService } from './location-schema.service';
import {
  erpClassification, isCustomerClassification, toDbCategory, type CustomerClassification,
} from '../../estilosMapa/utilidades/map-styles';

interface Row {
  id_geocerca: string;
  id_cliente_erp: number | null;
  nombre: string;
  color: string | null;
  geometria_json: string;
  activo: boolean;
  tipo: string;
  clasificacion: string | null;
  tipo_cliente_codigo: string | null;
  fecha_creacion_utc: Date;
  fecha_modificacion_utc: Date;
}

/** Ubicación del directorio: incluye las desactivadas. */
export interface DirectoryLocation extends ClientGeofence {
  active: boolean;
  createdAt: string;
}

/** Lo que se guarda en la auditoría (sin fechas, para comparar versiones). */
function snapshot(input: ClientGeofenceInput, active: boolean) {
  return { name: input.name, kind: input.kind, color: input.color, clienteId: input.clienteId,
    classification: input.classification, geometry: input.geometry, active };
}

@Injectable()
export class ClientGeofencesService {
  private readonly logger = new Logger(ClientGeofencesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly schema: LocationSchemaService,
    private readonly audit: LocationAuditService,
  ) {}

  /**
   * Ubicaciones activas (las comparten todos los usuarios y los celulares).
   * Los celulares solo reciben las de clientes; la web pide también las zonas.
   */
  async list(kinds: LocationKind[] = ['cliente']): Promise<ClientGeofence[]> {
    const rows = await this.rows(true);
    return rows.filter((row) => kinds.includes(row.kind)).map(({ active: _active, createdAt: _created, ...rest }) => rest);
  }

  /** Todas las ubicaciones, también las desactivadas, para el directorio. */
  async directory(): Promise<{ locations: DirectoryLocation[]; audit: boolean; zones: boolean; classification: boolean }> {
    const [locations, schema] = await Promise.all([this.rows(false), this.schema.get()]);
    return { locations, ...schema };
  }

  async upsert(id: string, input: ClientGeofenceInput, user: string | null = null): Promise<void> {
    const pool = await this.database.pool;
    const previous = (await this.rowsById([id]))[0];
    await this.write(pool.request(), id, input);
    const after = snapshot(input, true);
    if (!previous) {
      await this.audit.record(id, 'CREAR', user, null, after);
      return;
    }
    const before = snapshot(previous, previous.active);
    if (JSON.stringify(before) === JSON.stringify(after)) return; // guardado sin cambios
    await this.audit.record(id, previous.active ? 'MODIFICAR' : 'ACTIVAR', user, before, after);
  }

  /** Se desactiva (no se borra) para conservar la trazabilidad de paradas pasadas. */
  async remove(id: string, user: string | null = null): Promise<void> {
    const previous = (await this.rowsById([id]))[0];
    if (!previous || !previous.active) return;
    const pool = await this.database.pool;
    await pool.request()
      .input('id', sql.VarChar(64), id)
      .query(`UPDATE dbo.GPS_GeocercasCliente
              SET activo = 0, fecha_modificacion_utc = sysutcdatetime() WHERE id_geocerca = @id;`);
    await this.audit.record(id, 'DESACTIVAR', user, snapshot(previous, true), snapshot(previous, false));
  }

  /** Alta masiva en una sola transacción: o entran todas o ninguna. */
  async importMany(rows: ClientGeofenceInput[], user: string | null): Promise<{ created: number; ids: string[] }> {
    const pool = await this.database.pool;
    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    const ids: string[] = [];
    try {
      for (const input of rows) {
        const id = randomUUID();
        await this.write(new sql.Request(transaction), id, input);
        await this.audit.record(id, 'IMPORTAR', user, null, snapshot(input, true), transaction);
        ids.push(id);
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
    return { created: ids.length, ids };
  }

  /** Busca clientes en la copia local del ERP (dbo.ERP_Clientes, solo lectura). */
  async searchCustomers(query: string): Promise<Array<{ id: number; name: string; classification: CustomerClassification | null }>> {
    const term = query.trim();
    const pool = await this.database.pool;
    const numeric = /^\d{1,9}$/.test(term) ? Number(term) : null;
    const rows = (await pool.request()
      .input('like', sql.NVarChar(160), `%${term.replace(/[%_[]/g, (c) => `[${c}]`)}%`)
      .input('id', sql.Int, numeric)
      .query<{ id_cliente_erp: number; nombre: string; tipo_cliente_codigo: string | null }>(`
        SELECT TOP (25) id_cliente_erp, RTRIM(nombre) AS nombre, tipo_cliente_codigo
        FROM dbo.ERP_Clientes
        WHERE nombre IS NOT NULL AND (nombre LIKE @like OR id_cliente_erp = @id)
        ORDER BY nombre;
      `)).recordset;
    return rows.map((row) => ({
      id: Number(row.id_cliente_erp), name: row.nombre, classification: erpClassification(row.tipo_cliente_codigo),
    }));
  }

  /** Nombres de clientes del ERP por id, para mostrarlos en el directorio. */
  async customerNames(ids: number[]): Promise<Record<number, string>> {
    const unique = [...new Set(ids)].filter((id) => Number.isSafeInteger(id) && id > 0).slice(0, 2_000);
    if (!unique.length) return {};
    const pool = await this.database.pool;
    // Lista de enteros ya validados: no hay texto del usuario en la consulta
    const rows = (await pool.request().query<{ id_cliente_erp: number; nombre: string }>(`
      SELECT id_cliente_erp, RTRIM(nombre) AS nombre FROM dbo.ERP_Clientes
      WHERE id_cliente_erp IN (${unique.join(',')});
    `)).recordset;
    return Object.fromEntries(rows.map((row) => [Number(row.id_cliente_erp), row.nombre]));
  }

  private async write(request: sql.Request, id: string, input: ClientGeofenceInput): Promise<void> {
    const { zones, classification } = await this.schema.get();
    // Sin el script 029 solo se guardan clientes (las zonas quedan en el navegador)
    request
      .input('id', sql.VarChar(64), id)
      .input('clienteId', sql.Int, input.clienteId)
      .input('nombre', sql.NVarChar(150), input.name)
      .input('color', sql.VarChar(9), input.color)
      .input('forma', sql.VarChar(10), input.geometry.shape === 'circle' ? 'CIRCULO' : 'POLIGONO')
      .input('geometria', sql.NVarChar(sql.MAX), JSON.stringify(input.geometry))
      .input('tipo', sql.VarChar(10), input.kind === 'zona' ? 'ZONA' : 'CLIENTE')
      .input('clasificacion', sql.VarChar(10), input.classification ? toDbCategory(input.classification) : null);
    // Con el script 030 se guarda la clasificación manual (clientes sin ERP)
    const extraSet = `${zones ? ', tipo_ubicacion = @tipo' : ''}${classification ? ', clasificacion = @clasificacion' : ''}`;
    const extraCols = `${zones ? ', tipo_ubicacion' : ''}${classification ? ', clasificacion' : ''}`;
    const extraValues = `${zones ? ', @tipo' : ''}${classification ? ', @clasificacion' : ''}`;
    await request.query(`
      MERGE dbo.GPS_GeocercasCliente WITH (HOLDLOCK) AS g
      USING (SELECT @id AS id_geocerca) AS s ON g.id_geocerca = s.id_geocerca
      WHEN MATCHED THEN UPDATE SET
        id_cliente_erp = @clienteId, nombre = @nombre, color = @color, tipo_forma = @forma,
        geometria_json = @geometria, activo = 1, fecha_modificacion_utc = sysutcdatetime()${extraSet}
      WHEN NOT MATCHED THEN INSERT (id_geocerca, id_cliente_erp, nombre, color, tipo_forma, geometria_json${extraCols})
        VALUES (@id, @clienteId, @nombre, @color, @forma, @geometria${extraValues});
    `);
  }

  private async rows(onlyActive: boolean): Promise<DirectoryLocation[]> {
    return this.query(onlyActive ? 'WHERE g.activo = 1' : '', (request) => request);
  }

  private async rowsById(ids: string[]): Promise<DirectoryLocation[]> {
    return this.query('WHERE g.id_geocerca = @id', (request) => request.input('id', sql.VarChar(64), ids[0]));
  }

  private async query(where: string, bind: (request: sql.Request) => sql.Request): Promise<DirectoryLocation[]> {
    const { zones, classification } = await this.schema.get();
    const pool = await this.database.pool;
    // La clasificación de los clientes vinculados se lee del ERP (copia local, solo lectura)
    const rows = (await bind(pool.request()).query<Row>(`
      SELECT g.id_geocerca, g.id_cliente_erp, g.nombre, g.color, g.geometria_json, g.activo,
             ${zones ? 'g.tipo_ubicacion' : "'CLIENTE'"} AS tipo,
             ${classification ? 'g.clasificacion' : 'CAST(NULL AS varchar(10))'} AS clasificacion,
             c.tipo_cliente_codigo, g.fecha_creacion_utc, g.fecha_modificacion_utc
      FROM dbo.GPS_GeocercasCliente g
      LEFT JOIN dbo.ERP_Clientes c ON c.id_cliente_erp = g.id_cliente_erp
      ${where} ORDER BY g.nombre;
    `)).recordset;
    return rows.flatMap((row) => {
      try {
        return [{
          id: row.id_geocerca,
          name: row.nombre,
          kind: row.tipo === 'ZONA' ? 'zona' as const : 'cliente' as const,
          color: row.color,
          clienteId: row.id_cliente_erp === null ? null : Number(row.id_cliente_erp),
          classification: ((value) => (isCustomerClassification(value) ? value : null))(row.clasificacion?.trim().toLowerCase()),
          erpClassification: erpClassification(row.tipo_cliente_codigo),
          geometry: JSON.parse(row.geometria_json) as ClientGeofenceGeometry,
          active: Boolean(row.activo),
          createdAt: new Date(row.fecha_creacion_utc).toISOString(),
          updatedAt: new Date(row.fecha_modificacion_utc).toISOString(),
        }];
      } catch {
        this.logger.warn(`Geocerca de cliente ${row.id_geocerca} con geometría inválida; se omite.`);
        return [];
      }
    });
  }
}
