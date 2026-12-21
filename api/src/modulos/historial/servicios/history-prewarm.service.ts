import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { TripsService } from '../../recorridos/servicios/trips.service';
import type { TripSummary } from '../../recorridos/tipos/trip.types';
import { limaDate } from '../utilidades/lima-date';
import { HistoryService } from './history.service';

/** Espera tras arrancar, para no competir con el primer ciclo del recolector GPS. */
const FIRST_RUN_DELAY_MS = 30_000;
/** Lo mismo que pide la web al abrir un recorrido: así la clave guardada coincide. */
const WEB_PAGE_SIZE = 5_000;
/** Recorridos cerrados ya preparados que se recuerdan (para no volver a leerlos cada minuto). */
const MAX_WARMED = 400;

/**
 * Prepara en segundo plano el trazado ajustado a calles de los recorridos de hoy
 * (y, al arrancar, los de ayer). Así, al pulsar un recorrido en Rutas y recorridos
 * el mapa responde con lo ya calculado y no espera a OSRM.
 * Solo lee; no guarda nada en la base. OSRM_PREWARM_SECONDS=0 lo desactiva.
 */
@Injectable()
export class HistoryPrewarmService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HistoryPrewarmService.name);
  private timer: NodeJS.Timeout | null = null;
  private firstRun: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private stopped = false;
  /** Recorridos cerrados ya preparados: `id|fin`. Si el recorrido se recalcula, cambia la clave. */
  private readonly warmed = new Set<string>();

  constructor(
    private readonly config: ConfigService,
    private readonly trips: TripsService,
    private readonly history: HistoryService,
  ) {}

  onModuleInit(): void {
    const seconds = this.config.get<number>('osrm.prewarmSeconds', 60);
    if (!this.config.get<boolean>('osrm.enabled', true) || seconds <= 0) return;
    this.timer = setInterval(() => void this.trigger([0]), seconds * 1_000);
    this.timer.unref();
    this.firstRun = setTimeout(() => void this.trigger([0, 1]), FIRST_RUN_DELAY_MS);
    this.firstRun.unref();
    this.logger.log(`Recorridos ajustados a calles en segundo plano cada ${seconds} segundos.`);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.firstRun) clearTimeout(this.firstRun);
    await this.running;
  }

  /** @param daysBack 0 = hoy, 1 = ayer (en Lima). */
  private async trigger(daysBack: number[]): Promise<void> {
    // Si el ciclo anterior sigue (OSRM lento), no se acumulan consultas
    if (this.running) return;
    this.running = this.warm(daysBack).finally(() => {
      this.running = null;
    });
    await this.running;
  }

  private async warm(daysBack: number[]): Promise<void> {
    const now = new Date();
    for (const days of daysBack) {
      let trips: TripSummary[];
      try {
        trips = await this.trips.getTrips({ date: limaDate(now, days) });
      } catch (error) {
        this.logger.warn(`No se pudieron leer los recorridos para prepararlos: ${message(error)}`);
        return;
      }
      // Uno por uno: el servidor público de OSRM no admite muchas consultas a la vez
      for (const trip of trips) {
        if (this.stopped) return;
        if (trip.placa.toUpperCase().startsWith('CEL-')) continue; // celulares: los prepara su propio módulo
        const key = `${trip.idRecorrido}|${trip.fechaFinUtc ?? ''}`;
        if (trip.fechaFinUtc && this.warmed.has(key)) continue;
        try {
          // Mismo intervalo que pide la web: inicio y fin del recorrido, o «ahora» si sigue en curso
          const to = trip.fechaFinUtc ? new Date(trip.fechaFinUtc) : new Date();
          await this.history.getPositions(trip.idVehiculo, new Date(trip.fechaInicioUtc), to, 1, WEB_PAGE_SIZE);
          if (trip.fechaFinUtc) this.remember(key);
        } catch (error) {
          this.logger.warn(`No se pudo preparar el recorrido ${trip.idRecorrido}: ${message(error)}`);
        }
      }
    }
  }

  private remember(key: string): void {
    this.warmed.add(key);
    if (this.warmed.size > MAX_WARMED) this.warmed.delete(this.warmed.values().next().value!);
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
