import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { escribirArchivo, leerArchivo } from '../utilidades/archivo-clave';

/** La clave vive en config-mapa.js, solo en el servidor: nunca en el repositorio ni en la base. */
@Injectable()
export class ClaveMapaService {
  private readonly logger = new Logger(ClaveMapaService.name);

  constructor(private readonly config: ConfigService) {}

  private get archivo(): string { return this.config.get<string>('googleMaps.webKeyFile', ''); }

  /** Nunca se devuelve completa. */
  async terminaEn(): Promise<string | null> {
    const texto = await readFile(this.archivo, 'utf8').catch(() => '');
    return leerArchivo(texto)?.slice(-4) ?? null;
  }

  /** Entra en uso solo si `anotar` termina bien: no queda un cambio de clave sin su registro. */
  async guardar(clave: string, anotar: () => Promise<void>): Promise<void> {
    if (!this.archivo || !existsSync(dirname(this.archivo))) {
      throw new ServiceUnavailableException('La clave se cambia en la web publicada: aquí no existe su carpeta.');
    }
    const temporal = `${this.archivo}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporal, escribirArchivo(clave), { flush: true });
      await anotar();
      await rename(temporal, this.archivo);
    } catch (error) {
      await rm(temporal, { force: true }).catch(() => undefined);
      this.logger.error(`No se pudo guardar la clave del mapa: ${(error as NodeJS.ErrnoException).code ?? 'error'}`);
      throw new ServiceUnavailableException('No se pudo guardar la clave. Sigue la anterior.');
    }
  }
}
