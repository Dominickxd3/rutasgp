import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import type { MapUsage } from '../tipos/map-provider.types';
import { currentUsage } from '../utilidades/map-usage';

const SAVE_DELAY_MS = 5_000;

/**
 * Cuenta las imágenes pedidas a Google y corta al llegar al límite configurado.
 * Se guarda en un archivo para no perder la cuenta al reiniciar.
 */
@Injectable()
export class MapUsageService implements OnModuleDestroy {
  private readonly logger = new Logger(MapUsageService.name);
  private saved: MapUsage | null = null;
  private loaded = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly config: ConfigService) {}

  get current(): MapUsage {
    if (!this.loaded) {
      this.loaded = true;
      try {
        this.saved = JSON.parse(readFileSync(this.file, 'utf8')) as MapUsage;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          this.logger.warn(`No se pudo leer el consumo de mapas: ${(error as Error).message}`);
        }
      }
    }
    this.saved = currentUsage(this.saved, new Date());
    return this.saved;
  }

  get exhausted(): boolean {
    const { dayTiles, monthTiles } = this.current;
    return dayTiles >= this.config.get<number>('googleMaps.dailyLimit', 0)
      || monthTiles >= this.config.get<number>('googleMaps.monthlyLimit', 0);
  }

  /** Reserva una imagen antes de pedirla; false si ya se llegó al límite. */
  reserve(): boolean {
    if (this.exhausted) return false;
    const usage = this.current;
    usage.dayTiles += 1;
    usage.monthTiles += 1;
    this.timer ??= setTimeout(() => this.save(), SAVE_DELAY_MS).unref();
    return true;
  }

  onModuleDestroy(): void {
    if (this.timer) this.save();
  }

  private get file(): string {
    return resolve(this.config.get<string>('googleMaps.usageFile', '.datos/consumo-mapas.json'));
  }

  private save(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (error) {
      this.logger.error(`No se pudo guardar el consumo de mapas: ${(error as Error).message}`);
    }
  }
}
