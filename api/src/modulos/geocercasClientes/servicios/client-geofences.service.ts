import { randomUUID } from 'node:crypto';

import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import type {
  ClientGeofence, ClientGeofenceGeometry, ClientGeofenceInput, LocationKind,
} from '../validaciones/client-geofences.validation';
import { ErpCustomersService } from './erp-customers.service';
import { LocationAuditService, type AuditAction } from './location-audit.service';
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
  direccion: string | null;
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
  activo: boolean;
  tipo: string;
  clasificacion: string | null;
  tipo_cliente_codigo: string | null;
  estado_origen: string | null;
  fecha_creacion_utc: Date;
  fecha_modificacion_utc: Date;
}

/** Cliente adicional de una geocerca compartida. */
export interface PlaceCustomer { id: number; name: string; classification: CustomerClassification | null; annulled: boolean }

/** Ubicación del directorio: incluye las desactivadas. */
export interface DirectoryLocation extends ClientGeofence {
  active: boolean;
  createdAt: string;
  otherCustomers: PlaceCustomer[];
  /** El cliente principal está anulado en el ERP. */
  customerAnnulled: boolean;
}

/** Lo que se guarda en la auditoría (sin fechas, para comparar versiones). */
function snapshot(input: ClientGeofenceInput, active: boolean) {
  return { name: input.name, kind: input.kind, color: input.color, clienteId: input.clienteId, otherCustomerIds: input.otherCustomerIds ?? [],
    classification: input.classification, geometry: input.geometry, address: input.address ?? null, place: input.place ?? null, active };
}

@Injectable()
export class ClientGeofencesService {
  private readonly logger = new Logger(ClientGeofencesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly schema: LocationSchemaService,
    private readonly audit: LocationAuditService,
    private readonly erp: ErpCustomersService,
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
  async directory(): Promise<{ locations: DirectoryLocation[]; audit: boolean; zones: boolean; classification: boolean; shared: boolean; address: boolean; place: boolean }> {
    const [locations, schema] = await Promise.all([this.rows(false), this.schema.get()]);
    return { locations, ...schema };
  }

  /** Devuelve qué se hizo, o null si se guardó sin cambios. */
  async upsert(id: string, received: ClientGeofenceInput, user: string | null = null): Promise<AuditAction | null> {
    const pool = await this.database.pool;
    const previous = (await this.rowsById([id]))[0];
    // Una web abierta desde antes no envía los demás clientes: se conservan los que había
    const input = { ...received, address: received.address === undefined ? previous?.address ?? null : received.address,
      place: received.place === undefined ? previous?.place ?? null : received.place, otherCustomerIds: received.kind === 'zona' ? []
      : received.otherCustomerIds ?? (previous?.otherCustomerIds ?? []).filter((other) => other !== received.clienteId) };
    if (input.clienteId && (!previous?.active || previous.clienteId !== input.clienteId)) await this.exigirClienteActivo(input);
    const { shared } = await this.schema.get();
    if (input.otherCustomerIds.length && !shared) {
      throw new BadRequestException('Todavía no se pueden guardar varios clientes en una misma geocerca.');
    }
    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      await this.write(new sql.Request(transaction), id, input);
      if (shared) await this.writeOthers(new sql.Request(transaction), id, input.otherCustomerIds);
      await transaction.commit();
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    }
    const after = snapshot(input, true);
    if (!previous) {
      await this.audit.record(id, 'CREAR', user, null, after);
      return 'CREAR';
    }
    const before = snapshot(previous, previous.active);
    if (JSON.stringify(before) === JSON.stringify(after)) return null; // guardado sin cambios
    const action = previous.active ? 'MODIFICAR' : 'ACTIVAR';
    await this.audit.record(id, action, user, before, after);
    return action;
  }

  /** Se desactiva (no se borra) para conservar la trazabilidad de paradas pasadas. Devuelve su nombre si estaba activa. */
  async remove(id: string, user: string | null = null): Promise<string | null> {
    const previous = (await this.rowsById([id]))[0];
    if (!previous || !previous.active) return null;
    const pool = await this.database.pool;
    await pool.request()
      .input('id', sql.VarChar(64), id)
      .query(`UPDATE dbo.GPS_GeocercasCliente
              SET activo = 0, fecha_modificacion_utc = sysutcdatetime() WHERE id_geocerca = @id;`);
    await this.audit.record(id, 'DESACTIVAR', user, snapshot(previous, true), snapshot(previous, false));
    return previous.name;
  }

  /** Activa o anula sin tocar sus datos. El cambio y su historial van juntos: o quedan los dos o ninguno. */
  async cambiarEstado(id: string, activa: boolean, user: string): Promise<boolean> {
    const previous = (await this.rowsById([id]))[0];
    if (!previous || previous.active === activa) return false;
    const transaction = new sql.Transaction(await this.database.pool);
    await transaction.begin();
    try {
      const { recordset } = await new sql.Request(transaction)
        .input('id', sql.VarChar(64), id).input('activo', sql.Bit, activa)
        .query(`UPDATE dbo.GPS_GeocercasCliente SET activo = @activo, fecha_modificacion_utc = sysutcdatetime()
                OUTPUT inserted.id_geocerca WHERE id_geocerca = @id AND activo <> @activo;`);
      if (recordset.length) {
        await this.audit.record(id, activa ? 'ACTIVAR' : 'DESACTIVAR', user, snapshot(previous, !activa), snapshot(previous, activa), transaction);
      }
      await transaction.commit();
      return recordset.length > 0;
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    }
  }

  /** Con todos sus clientes anulados en el ERP, la geocerca se volvería a inhabilitar sola. */
  private async exigirClienteActivo({ clienteId, otherCustomerIds = [], name }: ClientGeofenceInput): Promise<void> {
    const ids = [clienteId!, ...otherCustomerIds];
    // Si el ERP no responde no se bloquea el trabajo
    const anulados = await this.erp.anulados(ids).catch(() => null);
    if (anulados && ids.every((id) => anulados.get(id))) {
      throw new BadRequestException(`«${name}» está anulado en el ERP. Su geocerca se habilitará cuando lo activen ahí.`);
    }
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
    // El maestro del ERP manda; la copia local solo cubre si no responde
    const current = await this.erp.byId(unique);
    return Object.fromEntries([
      ...rows.map((row) => [Number(row.id_cliente_erp), row.nombre] as const),
      ...[...current].map(([id, customer]) => [id, customer.name] as const),
    ]);
  }

  private async write(request: sql.Request, id: string, input: ClientGeofenceInput): Promise<void> {
    const { zones, classification, address, place } = await this.schema.get();
    // Sin el script 029 solo se guardan clientes (las zonas quedan en el navegador)
    request
      .input('id', sql.VarChar(64), id)
      .input('clienteId', sql.Int, input.clienteId)
      .input('nombre', sql.NVarChar(150), input.name)
      .input('color', sql.VarChar(9), input.color)
      .input('forma', sql.VarChar(10), input.geometry.shape === 'circle' ? 'CIRCULO' : 'POLIGONO')
      .input('geometria', sql.NVarChar(sql.MAX), JSON.stringify(input.geometry))
      .input('direccion', sql.NVarChar(250), input.address ?? null)
      .input('departamento', sql.NVarChar(60), input.place?.departamento ?? null)
      .input('provincia', sql.NVarChar(60), input.place?.provincia ?? null)
      .input('distrito', sql.NVarChar(60), input.place?.distrito ?? null)
      .input('tipo', sql.VarChar(10), input.kind === 'zona' ? 'ZONA' : 'CLIENTE')
      .input('clasificacion', sql.VarChar(10), input.classification ? toDbCategory(input.classification) : null);
    // Con el script 030 se guarda la clasificación manual (clientes sin ERP)
    const extraSet = `${zones ? ', tipo_ubicacion = @tipo' : ''}${classification ? ', clasificacion = @clasificacion' : ''}${address ? ', direccion = @direccion' : ''}${
      place ? ', departamento = @departamento, provincia = @provincia, distrito = @distrito' : ''}`;
    const extraCols = `${zones ? ', tipo_ubicacion' : ''}${classification ? ', clasificacion' : ''}${address ? ', direccion' : ''}${place ? ', departamento, provincia, distrito' : ''}`;
    const extraValues = `${zones ? ', @tipo' : ''}${classification ? ', @clasificacion' : ''}${address ? ', @direccion' : ''}${place ? ', @departamento, @provincia, @distrito' : ''}`;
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

  /** Los que ya no están se marcan, no se borran. Los ids son enteros ya validados. */
  private async writeOthers(request: sql.Request, id: string, ids: number[]): Promise<void> {
    const listed = ids.length ? ids.join(',') : 'NULL';
    await request.input('id', sql.VarChar(64), id).query(`
      UPDATE dbo.GPS_GeocercaOtrosClientes SET activo = CASE WHEN id_cliente_erp IN (${listed}) THEN 1 ELSE 0 END,
        fecha_modificacion_utc = sysutcdatetime()
      WHERE id_geocerca = @id AND activo <> CASE WHEN id_cliente_erp IN (${listed}) THEN 1 ELSE 0 END;
      ${ids.length ? `INSERT INTO dbo.GPS_GeocercaOtrosClientes (id_geocerca, id_cliente_erp)
        SELECT @id, n.id FROM (VALUES ${ids.map((other) => `(${other})`).join(',')}) n(id)
        WHERE NOT EXISTS (SELECT 1 FROM dbo.GPS_GeocercaOtrosClientes o WHERE o.id_geocerca = @id AND o.id_cliente_erp = n.id);` : ''}`);
  }

  private async others(): Promise<Map<string, PlaceCustomer[]>> {
    const places = new Map<string, PlaceCustomer[]>();
    if (!(await this.schema.get()).shared) return places;
    const { recordset } = await (await this.database.pool).request().query<{
      id_geocerca: string; id: number; nombre: string | null; tipo: string | null; estado: string | null }>(`
      SELECT o.id_geocerca, o.id_cliente_erp AS id, RTRIM(c.nombre) AS nombre, c.tipo_cliente_codigo AS tipo, c.estado_origen AS estado
      FROM dbo.GPS_GeocercaOtrosClientes o
      LEFT JOIN dbo.ERP_Clientes c ON c.id_cliente_erp = o.id_cliente_erp
      WHERE o.activo = 1 ORDER BY o.fecha_creacion_utc, o.id_cliente_erp;`);
    const current = await this.erp.byId(recordset.map((row) => Number(row.id)));
    for (const row of recordset) {
      const known = current.get(Number(row.id));
      const list = places.get(row.id_geocerca) ?? [];
      list.push({ id: Number(row.id), name: known?.name ?? row.nombre ?? 'Cliente sin nombre',
        classification: known ? known.classification : erpClassification(row.tipo), annulled: known?.annulled ?? row.estado?.trim() === '1' });
      places.set(row.id_geocerca, list);
    }
    return places;
  }

  private async rows(onlyActive: boolean): Promise<DirectoryLocation[]> {
    return this.query(onlyActive ? 'WHERE g.activo = 1' : '', (request) => request);
  }

  private async rowsById(ids: string[]): Promise<DirectoryLocation[]> {
    return this.query('WHERE g.id_geocerca = @id', (request) => request.input('id', sql.VarChar(64), ids[0]));
  }

  private async query(where: string, bind: (request: sql.Request) => sql.Request): Promise<DirectoryLocation[]> {
    const { zones, classification, address, place } = await this.schema.get();
    const pool = await this.database.pool;
    // La clasificación de los clientes vinculados es la del ERP; la copia local es el respaldo
    const rows = (await bind(pool.request()).query<Row>(`
      SELECT g.id_geocerca, g.id_cliente_erp, g.nombre, g.color, g.geometria_json, g.activo,
             ${zones ? 'g.tipo_ubicacion' : "'CLIENTE'"} AS tipo,
             ${classification ? 'g.clasificacion' : 'CAST(NULL AS varchar(10))'} AS clasificacion,
             ${address ? 'g.direccion' : 'CAST(NULL AS nvarchar(250))'} AS direccion,
             ${place ? 'g.departamento, g.provincia, g.distrito'
    : 'CAST(NULL AS nvarchar(60)) AS departamento, CAST(NULL AS nvarchar(60)) AS provincia, CAST(NULL AS nvarchar(60)) AS distrito'},
             c.tipo_cliente_codigo, c.estado_origen, g.fecha_creacion_utc, g.fecha_modificacion_utc
      FROM dbo.GPS_GeocercasCliente g
      LEFT JOIN dbo.ERP_Clientes c ON c.id_cliente_erp = g.id_cliente_erp
      ${where} ORDER BY g.nombre;
    `)).recordset;
    const others = await this.others();
    const customers = await this.erp.byId(rows.flatMap((row) => (row.id_cliente_erp === null ? [] : [Number(row.id_cliente_erp)])));
    return rows.flatMap((row) => {
      const current = customers.get(Number(row.id_cliente_erp));
      try {
        return [{
          id: row.id_geocerca,
          name: row.nombre,
          kind: row.tipo === 'ZONA' ? 'zona' as const : 'cliente' as const,
          color: row.color,
          clienteId: row.id_cliente_erp === null ? null : Number(row.id_cliente_erp),
          classification: ((value) => (isCustomerClassification(value) ? value : null))(row.clasificacion?.trim().toLowerCase()),
          erpClassification: current ? current.classification : erpClassification(row.tipo_cliente_codigo),
          otherCustomers: others.get(row.id_geocerca) ?? [],
          otherCustomerIds: (others.get(row.id_geocerca) ?? []).map((customer) => customer.id),
          customerAnnulled: current?.annulled ?? row.estado_origen?.trim() === '1',
          geometry: JSON.parse(row.geometria_json) as ClientGeofenceGeometry,
          address: row.direccion,
          place: row.departamento || row.provincia || row.distrito
            ? { departamento: row.departamento, provincia: row.provincia, distrito: row.distrito } : null,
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
