import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { CambiosService } from '../../tiempoReal/tiempo-real.module';
import { MARCA_PUNTOS } from '../consultas/puntos-entrega.queries';
import { crearVigia } from '../utilidades/vigia';

const CADA_MS = 3_000;

/** GP Comercial es otro sistema y no avisa: aquí se mira si algún punto cambió y se reparte a las webs y celulares. */
@Injectable()
export class VigilarPuntosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VigilarPuntosService.name);
  private timer: NodeJS.Timeout | null = null;
  private cerrado = false;
  private readonly revisar = crearVigia(
    () => this.leerMarca(),
    () => this.cambios.publicar({ tema: 'puntos', usuario: null, pestana: null }),
    (error) => this.logger.warn(`No se pudo revisar si cambiaron los puntos de entrega: ${error instanceof Error ? error.message : error}`),
  );

  constructor(private readonly database: DatabaseService, private readonly cambios: CambiosService) {}

  onModuleInit(): void { this.programar(); }

  onModuleDestroy(): void {
    this.cerrado = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private async leerMarca(): Promise<string> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).query<{ marca: string }>(MARCA_PUNTOS);
    return recordset[0].marca;
  }

  /** La siguiente revisión se programa al terminar la anterior: nunca hay dos a la vez. */
  private programar(): void {
    this.timer = setTimeout(() => void this.revisar().finally(() => { if (!this.cerrado) this.programar(); }), CADA_MS);
    this.timer.unref();
  }
}
