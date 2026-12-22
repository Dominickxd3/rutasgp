import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { CambiosService } from '../../tiempoReal/tiempo-real.module';
import { cambioPorErp, USUARIO_ERP } from '../utilidades/estado-erp';
import { ClientGeofencesService } from './client-geofences.service';
import { ErpCustomersService } from './erp-customers.service';
import { LocationSchemaService } from './location-schema.service';

const CADA_MS = 60_000;

/**
 * Las geocercas siguen el estado de su cliente en el ERP (solo lectura): anulado la inhabilita y
 * activo la vuelve a habilitar. Necesita el historial (database/029) para saber cuáles anuló una persona.
 */
@Injectable()
export class EstadoErpService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EstadoErpService.name);
  private timer: NodeJS.Timeout | null = null;
  private revisando = false;
  /** Último estado visto, para avisar cuando cambia uno solo de los clientes de un lugar. */
  private readonly vistos = new Map<number, boolean>();

  constructor(
    private readonly config: ConfigService,
    private readonly database: DatabaseService,
    private readonly schema: LocationSchemaService,
    private readonly erp: ErpCustomersService,
    private readonly geofences: ClientGeofencesService,
    private readonly cambios: CambiosService,
  ) {}

  onModuleInit(): void {
    // Solo la copia que recolecta el GPS: dos a la vez harían el mismo cambio
    if (!this.config.get<boolean>('collection.enabled', false)) return;
    this.timer = setInterval(() => void this.revisar(), CADA_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async revisar(): Promise<void> {
    if (this.revisando) return;
    this.revisando = true;
    try {
      if (!(await this.schema.get()).audit) return;
      const vinculadas = await this.vinculadas();
      if (!vinculadas.length) return;
      const anulados = await this.erp.anulados(vinculadas.flatMap((item) => item.clientes));
      const cambiaron = this.cambiaron(anulados);
      for (const item of vinculadas) {
        const accion = cambioPorErp(item, item.clientes.map((id) => anulados.get(id)));
        if (!accion && item.activa) await this.avisarClientes(item, cambiaron, anulados);
        if (!accion || !(await this.geofences.cambiarEstado(item.id, accion === 'ACTIVAR', USUARIO_ERP))) continue;
        this.logger.log(`${accion} «${item.nombre}»: cambió el estado de su cliente en el ERP.`);
        this.cambios.publicar({ tema: 'geocercas', accion, id: item.id, nombre: item.nombre, usuario: USUARIO_ERP, porErp: true, pestana: null });
      }
    } catch (error) {
      this.logger.warn(`No se revisó el estado de los clientes en el ERP: ${error instanceof Error ? error.message : error}`);
    } finally {
      this.revisando = false;
    }
  }

  private cambiaron(anulados: Map<number, boolean>): number[] {
    const ids = [...anulados].filter(([id, anulado]) => this.vistos.has(id) && this.vistos.get(id) !== anulado).map(([id]) => id);
    anulados.forEach((anulado, id) => this.vistos.set(id, anulado));
    ids.forEach((id) => this.erp.olvidar(id));
    return ids;
  }

  private async avisarClientes(item: { id: string; nombre: string; clientes: number[] }, cambiaron: number[], anulados: Map<number, boolean>) {
    const ids = item.clientes.filter((id) => cambiaron.includes(id));
    if (!ids.length) return;
    const nombres = await this.erp.byId(ids);
    for (const id of ids) {
      this.cambios.publicar({ tema: 'geocercas', accion: anulados.get(id) ? 'CLIENTE_ANULADO' : 'CLIENTE_ACTIVADO', id: item.id,
        nombre: item.nombre, cliente: nombres.get(id)?.name, usuario: USUARIO_ERP, porErp: true, pestana: null });
    }
  }

  private async vinculadas() {
    const pool = await this.database.pool;
    const { recordset } = await pool.request()
      .input('activar', sql.VarChar(12), 'ACTIVAR').input('anular', sql.VarChar(12), 'DESACTIVAR')
      .query<{ id_geocerca: string; nombre: string; id_cliente_erp: number; activo: boolean; usuario: string | null }>(`
        SELECT g.id_geocerca, g.nombre, g.id_cliente_erp, g.activo, a.usuario
        FROM dbo.GPS_GeocercasCliente g
        OUTER APPLY (SELECT TOP (1) usuario FROM dbo.GPS_GeocercasAuditoria
          WHERE id_geocerca = g.id_geocerca AND accion IN (@activar, @anular) ORDER BY id_auditoria DESC) a
        WHERE g.id_cliente_erp IS NOT NULL;`);
    const otros = new Map<string, number[]>();
    if ((await this.schema.get()).shared) {
      const { recordset: filas } = await pool.request().query<{ id_geocerca: string; id_cliente_erp: number }>(
        'SELECT id_geocerca, id_cliente_erp FROM dbo.GPS_GeocercaOtrosClientes WHERE activo = 1;');
      for (const fila of filas) otros.set(fila.id_geocerca, [...otros.get(fila.id_geocerca) ?? [], Number(fila.id_cliente_erp)]);
    }
    return recordset.map((row) => ({ id: row.id_geocerca, nombre: row.nombre, clientes: [Number(row.id_cliente_erp), ...otros.get(row.id_geocerca) ?? []],
      activa: Boolean(row.activo), ultimoCambioDe: row.usuario }));
  }
}
