import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { LocationAuditService } from '../../geocercasClientes/servicios/location-audit.service';
import type { LatLng } from '../tipos/geofence.types';
import type { PlantGeofenceInput } from '../validaciones/plant-geofence.validation';
import { GeofencesService } from './geofences.service';

export interface PlantSede {
  id: number;
  code: string;
  name: string;
}

export interface ManagedPlantGeofence {
  id: string;
  sedeId: number;
  sedeName: string;
  name: string;
  active: boolean;
  vertices: LatLng[];
  createdAt: string;
}

interface Row {
  id_geocerca: string;
  id_sede: number;
  sede_nombre: string;
  nombre: string;
  activo: boolean;
  geometria_json: string;
  fecha_creacion_utc: Date;
}

function verticesOf(json: string): LatLng[] {
  try {
    const parsed = JSON.parse(json) as { vertices?: LatLng[] };
    return Array.isArray(parsed.vertices) ? parsed.vertices : [];
  } catch {
    return [];
  }
}

const toManaged = (row: Row): ManagedPlantGeofence => ({
  id: row.id_geocerca, sedeId: row.id_sede, sedeName: row.sede_nombre, name: row.nombre, active: row.activo,
  vertices: verticesOf(row.geometria_json), createdAt: row.fecha_creacion_utc.toISOString(),
});

const SELECT = `SELECT g.id_geocerca, g.id_sede, s.nombre AS sede_nombre, g.nombre, g.activo, g.geometria_json, g.fecha_creacion_utc
  FROM dbo.GPS_Geocercas g JOIN dbo.GPS_Sedes s ON s.id_sede = g.id_sede`;

/**
 * Altas, cambios y activación de las geocercas de sede (dbo.GPS_Geocercas). Nunca borra:
 * «eliminar» desactiva. Los eventos ya registrados no cambian; el algoritmo de planta usa
 * la forma nueva desde el siguiente cálculo.
 */
@Injectable()
export class PlantGeofenceAdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly geofences: GeofencesService,
    private readonly audit: LocationAuditService,
  ) {}

  async sedes(): Promise<PlantSede[]> {
    const pool = await this.database.pool;
    const rows = (await pool.request().query<{ id_sede: number; codigo_sede: string; nombre: string }>(
      'SELECT id_sede, codigo_sede, nombre FROM dbo.GPS_Sedes WHERE activo = 1 ORDER BY nombre;',
    )).recordset;
    return rows.map((row) => ({ id: row.id_sede, code: row.codigo_sede, name: row.nombre }));
  }

  /** Todas las geocercas de sede, activas e inactivas (para el directorio). */
  async list(): Promise<ManagedPlantGeofence[]> {
    const pool = await this.database.pool;
    return (await pool.request().query<Row>(`${SELECT} ORDER BY s.nombre, g.nombre;`)).recordset.map(toManaged);
  }

  async create(input: PlantGeofenceInput, user: string | null): Promise<ManagedPlantGeofence> {
    const id = randomUUID();
    await this.inTransaction(async (transaction) => {
      await this.assertSede(transaction, input.sedeId);
      await this.write(transaction, input)
        .input('id', sql.VarChar(50), id)
        .query(`INSERT INTO dbo.GPS_Geocercas (id_geocerca, id_sede, nombre, tipo_forma, geometria_json, activo)
                VALUES (@id, @sede, @nombre, 'POLIGONO', @geometria, 1);`);
      await this.audit.record(id, 'CREAR', user, null, input, transaction);
    });
    return this.get(id);
  }

  async update(id: string, input: PlantGeofenceInput, user: string | null): Promise<ManagedPlantGeofence> {
    const before = await this.get(id);
    await this.inTransaction(async (transaction) => {
      await this.assertSede(transaction, input.sedeId);
      await this.write(transaction, input)
        .input('id', sql.VarChar(50), id)
        .query(`UPDATE dbo.GPS_Geocercas SET id_sede = @sede, nombre = @nombre, tipo_forma = 'POLIGONO',
                  geometria_json = @geometria WHERE id_geocerca = @id;`);
      await this.audit.record(id, 'MODIFICAR', user, before, input, transaction);
    });
    return this.get(id);
  }

  async setActive(id: string, active: boolean, user: string | null): Promise<ManagedPlantGeofence> {
    const before = await this.get(id);
    if (before.active === active) return before;
    await this.inTransaction(async (transaction) => {
      if (!active) {
        const others = await new sql.Request(transaction)
          .input('sede', sql.Int, before.sedeId).input('id', sql.VarChar(50), id)
          .query<{ total: number }>(`SELECT COUNT(*) AS total FROM dbo.GPS_Geocercas WITH (UPDLOCK)
            WHERE id_sede = @sede AND activo = 1 AND id_geocerca <> @id;`);
        if (others.recordset[0].total === 0) {
          throw new BadRequestException(
            `«${before.name}» es la única geocerca activa de ${before.sedeName}: sin ella no se detectan salidas ni retornos. Crea o activa otra antes.`,
          );
        }
      }
      await new sql.Request(transaction)
        .input('id', sql.VarChar(50), id).input('activo', sql.Bit, active)
        .query('UPDATE dbo.GPS_Geocercas SET activo = @activo WHERE id_geocerca = @id;');
      await this.audit.record(id, active ? 'ACTIVAR' : 'DESACTIVAR', user, { activo: before.active }, { activo: active }, transaction);
    });
    return this.get(id);
  }

  private async get(id: string): Promise<ManagedPlantGeofence> {
    const pool = await this.database.pool;
    const row = (await pool.request().input('id', sql.VarChar(50), id)
      .query<Row>(`${SELECT} WHERE g.id_geocerca = @id;`)).recordset[0];
    if (!row) throw new NotFoundException('La geocerca de sede no existe.');
    return toManaged(row);
  }

  private write(transaction: sql.Transaction, input: PlantGeofenceInput): sql.Request {
    return new sql.Request(transaction)
      .input('sede', sql.Int, input.sedeId)
      .input('nombre', sql.VarChar(100), input.name)
      .input('geometria', sql.NVarChar(sql.MAX), JSON.stringify({ shape: 'polygon', vertices: input.vertices }));
  }

  private async assertSede(transaction: sql.Transaction, sedeId: number): Promise<void> {
    const found = await new sql.Request(transaction).input('sede', sql.Int, sedeId)
      .query('SELECT 1 AS ok FROM dbo.GPS_Sedes WHERE id_sede = @sede AND activo = 1;');
    if (found.recordset.length === 0) throw new BadRequestException('La sede no existe o está inactiva.');
  }

  private async inTransaction(work: (transaction: sql.Transaction) => Promise<void>): Promise<void> {
    const transaction = new sql.Transaction(await this.database.pool);
    await transaction.begin();
    try {
      await work(transaction);
      await transaction.commit();
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    } finally {
      // El algoritmo de planta y el mapa leen la forma nueva en la siguiente consulta
      this.geofences.invalidate();
    }
  }
}
