import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { limaTodayStart } from '../utilidades/lima-day';
import { MobileTrackingService } from './mobile-tracking.service';

/** Espera tras arrancar la API, para no competir con el primer ciclo del recolector GPS. */
const FIRST_RUN_DELAY_MS = 20_000;

/**
 * Ajusta a calles, en segundo plano, el recorrido de hoy de cada celular y de su
 * camión asignado. Así, al abrir un celular en Rutas y recorridos la ruta ya está
 * ajustada y no hay que esperar a OSRM. Solo lee; no guarda nada en la base.
 * OSRM_PREWARM_SECONDS=0 lo desactiva.
 */
@Injectable()
export class RoadPrewarmService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RoadPrewarmService.name);
  private timer: NodeJS.Timeout | null = null;
  private firstRun: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly tracking: MobileTrackingService,
  ) {}

  onModuleInit(): void {
    const seconds = this.config.get<number>('osrm.prewarmSeconds', 60);
    if (!this.config.get<boolean>('osrm.enabled', true) || seconds <= 0) {
      this.logger.log('Ajuste a calles en segundo plano desactivado.');
      return;
    }
    this.timer = setInterval(() => void this.trigger(), seconds * 1_000);
    this.timer.unref();
    this.firstRun = setTimeout(() => void this.trigger(), FIRST_RUN_DELAY_MS);
    this.firstRun.unref();
    this.logger.log(`Ajuste a calles en segundo plano cada ${seconds} segundos.`);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.firstRun) clearTimeout(this.firstRun);
    await this.running;
  }

  private async trigger(): Promise<void> {
    // Si el ciclo anterior sigue (OSRM lento), no se acumulan consultas
    if (this.running) return;
    this.running = this.warm().finally(() => {
      this.running = null;
    });
    await this.running;
  }

  private async warm(): Promise<void> {
    const to = new Date();
    try {
      await this.tracking.live(limaTodayStart(to), to, { matchRoads: true });
    } catch (error) {
      this.logger.warn(`No se pudo preparar el ajuste a calles: ${error instanceof Error ? error.message : error}`);
    }
  }
}
