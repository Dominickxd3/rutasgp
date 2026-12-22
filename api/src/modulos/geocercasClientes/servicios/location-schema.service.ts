import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../../baseDatos/database.service';

/** Cada cuánto se vuelve a mirar si ya se aplicó el script 029. */
const RECHECK_MS = 5 * 60_000;

export interface LocationSchema {
  /** Existe dbo.GPS_GeocercasAuditoria. */
  audit: boolean;
  /** Existe la columna tipo_ubicacion: las zonas operativas se guardan en el servidor. */
  zones: boolean;
  /** Existe la columna clasificacion (script 030): clientes sin ERP con clasificación manual. */
  classification: boolean;
  /** Existe dbo.GPS_GeocercaOtrosClientes (script 038): varios clientes en una geocerca. */
  shared: boolean;
  /** Existe la columna direccion (script 040). */
  address: boolean;
  /** Existen departamento, provincia y distrito (script 041). */
  place: boolean;
}

/**
 * Indica qué partes del script 029 están aplicadas, para que la API funcione
 * igual antes y después de aplicarlo (sin auditoría ni zonas mientras no exista).
 */
@Injectable()
export class LocationSchemaService {
  private cached: { value: LocationSchema; at: number } | null = null;

  constructor(private readonly database: DatabaseService) {}

  async get(): Promise<LocationSchema> {
    if (this.cached && Date.now() - this.cached.at < RECHECK_MS) return this.cached.value;
    const pool = await this.database.pool;
    const row = (await pool.request().query<{ audit: number; zones: number; classification: number; shared: number; address: number; place: number }>(`
      SELECT CASE WHEN OBJECT_ID(N'dbo.GPS_GeocercasAuditoria', N'U') IS NULL THEN 0 ELSE 1 END AS audit,
             CASE WHEN COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'tipo_ubicacion') IS NULL THEN 0 ELSE 1 END AS zones,
             CASE WHEN COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'clasificacion') IS NULL THEN 0 ELSE 1 END AS classification,
             CASE WHEN OBJECT_ID(N'dbo.GPS_GeocercaOtrosClientes', N'U') IS NULL THEN 0 ELSE 1 END AS shared,
             CASE WHEN COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'direccion') IS NULL THEN 0 ELSE 1 END AS address,
             CASE WHEN COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'distrito') IS NULL THEN 0 ELSE 1 END AS place;
    `)).recordset[0];
    const value = { audit: row?.audit === 1, zones: row?.zones === 1, classification: row?.classification === 1,
      shared: row?.shared === 1, address: row?.address === 1, place: row?.place === 1 };
    this.cached = { value, at: Date.now() };
    return value;
  }
}
