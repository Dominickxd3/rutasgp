import { Injectable, Logger } from '@nestjs/common';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { erpClassification, type CustomerClassification } from '../../estilosMapa/utilidades/map-styles';
import { direccionesQuery, elegirDirecciones, type DireccionCliente, type FilaDireccion } from '../utilidades/direccion-cliente';
import { limpiarUbigeos, ubigeosQuery, type Ubigeo } from '../utilidades/ubigeos';
import { customerCondition, customersByIdQuery, customerSearchQuery, customerStatesQuery } from '../utilidades/erp-customers.query';

export interface ErpCustomer {
  id: number;
  name: string;
  classification: CustomerClassification | null;
  annulled: boolean;
}

interface Row { id: number; nombre: string; tipo: string | null; anulado: string | null }

const SEARCH_TIMEOUT_MS = 12_000;
const LOOKUP_TIMEOUT_MS = 4_000;
const FRESH_MS = 10 * 60_000;
/** Si el ERP no responde, no se vuelve a esperar en cada consulta de la web o de un celular. */
const RETRY_MS = 60_000;
/** El catálogo de distritos casi no cambia. */
const UBIGEOS_MS = 24 * 60 * 60_000;
const YEAR_MS = 365 * 86_400_000;

/** Clientes del maestro de analíticas del ERP, en vivo y solo lectura. */
@Injectable()
export class ErpCustomersService {
  private readonly logger = new Logger(ErpCustomersService.name);
  private readonly known = new Map<number, { customer: ErpCustomer | null; until: number }>();
  private retryAt = 0;
  private lugares: { lista: Ubigeo[]; until: number } | null = null;

  constructor(private readonly database: DatabaseService) {}

  /** Si el ERP no responde, busca en la copia local para no dejar sin opciones. */
  async search(text: string): Promise<ErpCustomer[]> {
    const since = new Date(Date.now() - YEAR_MS).toISOString().slice(0, 10).replaceAll('-', '');
    const query = customerSearchQuery(text, since);
    if (!query) return [];
    try {
      const { recordset } = await sqlRequest(await this.database.pool, SEARCH_TIMEOUT_MS).query<Row>(query);
      return recordset.map(toCustomer);
    } catch (error) {
      this.logger.warn(`El maestro del ERP no respondió; se usa la copia local: ${message(error)}`);
      return this.searchLocal(text);
    }
  }

  /** Nombre y clasificación actuales por id. Los que falten no se pudieron leer del ERP. */
  async byId(ids: number[]): Promise<Map<number, ErpCustomer>> {
    const wanted = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0 && id <= 2147483647);
    const now = Date.now();
    const missing = wanted.filter((id) => (this.known.get(id)?.until ?? 0) < now).slice(0, 500);
    if (missing.length && now >= this.retryAt) {
      try {
        const { recordset } = await sqlRequest(await this.database.pool, LOOKUP_TIMEOUT_MS).query<Row>(customersByIdQuery(missing));
        const found = new Map(recordset.map((row) => [Number(row.id), toCustomer(row)]));
        missing.forEach((id) => this.known.set(id, { customer: found.get(id) ?? null, until: now + FRESH_MS }));
      } catch (error) {
        this.retryAt = now + RETRY_MS;
        this.logger.warn(`No se leyeron clientes del ERP: ${message(error)}`);
      }
    }
    return new Map(wanted.flatMap((id) => {
      const customer = this.known.get(id)?.customer;
      return customer ? [[id, customer] as const] : [];
    }));
  }

  /** Dónde está el cliente según el ERP, en vivo. La primera es la principal. */
  async direcciones(id: number): Promise<DireccionCliente[]> {
    const { recordset } = await sqlRequest(await this.database.pool, LOOKUP_TIMEOUT_MS).query<FilaDireccion>(direccionesQuery(id));
    return elegirDirecciones(recordset);
  }

  /** Distritos del Perú para elegir. Si el ERP no responde, vale la última lista leída. */
  async ubigeos(): Promise<Ubigeo[]> {
    if (this.lugares && this.lugares.until > Date.now()) return this.lugares.lista;
    try {
      const { recordset } = await sqlRequest(await this.database.pool, SEARCH_TIMEOUT_MS).query<Ubigeo>(ubigeosQuery());
      this.lugares = { lista: limpiarUbigeos(recordset), until: Date.now() + UBIGEOS_MS };
    } catch (error) {
      if (!this.lugares) throw error;
      this.logger.warn(`No se actualizó el catálogo de distritos: ${message(error)}`);
    }
    return this.lugares.lista;
  }

  /** Cambió en el ERP: la siguiente consulta lo vuelve a leer. */
  olvidar(id: number): void {
    this.known.delete(id);
  }

  /** Clientes anulados (true) o activos (false) ahora mismo. Falla si el ERP no responde. */
  async anulados(ids: number[]): Promise<Map<number, boolean>> {
    const wanted = [...new Set(ids)];
    const states = new Map<number, boolean>();
    for (let from = 0; from < wanted.length; from += 500) {
      const { recordset } = await sqlRequest(await this.database.pool, LOOKUP_TIMEOUT_MS)
        .query<{ id: number; anulado: string | null }>(customerStatesQuery(wanted.slice(from, from + 500)));
      for (const { id, anulado } of recordset) {
        const value = String(anulado ?? '').trim();
        // Cualquier otro valor no dice nada: no se decide con él
        if (value === '0' || value === '1') states.set(Number(id), value === '1');
      }
    }
    return states;
  }

  private async searchLocal(text: string): Promise<ErpCustomer[]> {
    const pool = await this.database.pool;
    // Código, RUC y abreviatura existen desde database/036
    const { recordset: [schema] } = await pool.request().query<{ completa: number }>(
      "SELECT CASE WHEN COL_LENGTH('dbo.ERP_Clientes', 'ruc') IS NULL THEN 0 ELSE 1 END AS completa;");
    const condition = customerCondition(text, schema.completa
      ? { id: 'id_cliente_erp', names: ['nombre', 'abreviatura'], codes: ['codigo', 'ruc'] }
      : { id: 'id_cliente_erp', names: ['nombre'], codes: [] });
    if (!condition) return [];
    const { recordset } = await pool.request().query<Row>(`
      SELECT TOP (25) id_cliente_erp AS id, RTRIM(nombre) AS nombre, tipo_cliente_codigo AS tipo, estado_origen AS anulado
      FROM dbo.ERP_Clientes
      WHERE nombre IS NOT NULL AND ISNULL(estado_origen, '0') = '0' AND ${condition}
      ORDER BY nombre;`);
    return recordset.map(toCustomer);
  }
}

const toCustomer = (row: Row): ErpCustomer =>
  ({ id: Number(row.id), name: row.nombre, classification: erpClassification(row.tipo),
    annulled: String(row.anulado ?? '').trim() === '1' });

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));
