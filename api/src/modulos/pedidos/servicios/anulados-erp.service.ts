import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { CambiosService } from '../../tiempoReal/tiempo-real.module';

const CADA_MS = 60_000;
const LIMA_MS = 5 * 60 * 60_000;

/**
 * Retira del camión los pedidos que el ERP anuló, aunque nadie tenga la web abierta. La regla es la
 * misma de la pantalla: la aplica `sp_ConsultarDespachoCamara`, que revisa todas las cargas vigentes.
 */
@Injectable()
export class AnuladosErpService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AnuladosErpService.name);
  private timer: NodeJS.Timeout | null = null;
  private revisando = false;
  /** Última anulación ya avisada, con el reloj de la base. */
  private desde: Date | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly database: DatabaseService,
    private readonly cambios: CambiosService,
  ) {}

  onModuleInit(): void {
    // Solo la copia que recolecta el GPS: dos a la vez repetirían la consulta al ERP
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
      const pool = await this.database.pool;
      const { recordset: [estado] } = await sqlRequest(pool, 30_000).query<{ cargas: number; ahora: Date }>(
        'SELECT COUNT(*) AS cargas, CONVERT(datetime2(3), SYSUTCDATETIME()) AS ahora FROM dbo.Distribucion_CargaPedido;');
      this.desde ??= estado.ahora;
      if (estado.cargas > 0) {
        const hoy = new Date(Math.floor((estado.ahora.getTime() - LIMA_MS) / 86_400_000) * 86_400_000);
        await sqlRequest(pool, 50_000)
          .input('Desde', sql.Date, hoy)
          .input('HastaExclusiva', sql.Date, new Date(hoy.getTime() + 86_400_000))
          .query('EXEC dbo.sp_ConsultarDespachoCamara @Desde, @HastaExclusiva;');
      }
      // También las que retiró una pantalla abierta: las demás webs todavía no lo saben
      const { recordset } = await sqlRequest(pool, 30_000).input('desde', sql.DateTime2(3), this.desde).query<{ numero: string; placa: string; fecha: Date }>(`
        SELECT RTRIM(numero) AS numero, RTRIM(placa_anterior) AS placa, fecha_deteccion_utc AS fecha
        FROM dbo.vDistribucion_PedidosAnulados
        WHERE id_vehiculo_anterior IS NOT NULL AND fecha_deteccion_utc > @desde
        ORDER BY fecha_deteccion_utc;`);
      if (!recordset.length) return;
      this.desde = recordset[recordset.length - 1].fecha;
      this.logger.log(`Anulados en el ERP y retirados de su camión: ${recordset.map(({ numero, placa }) => `${numero} (${placa})`).join(', ')}`);
      this.cambios.publicar({ tema: 'pedidos', usuario: null, porErp: true, pestana: null });
    } catch (error) {
      this.logger.warn(`No se revisaron los pedidos anulados en el ERP: ${error instanceof Error ? error.message : error}`);
    } finally {
      this.revisando = false;
    }
  }
}
