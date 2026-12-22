import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { BadRequestException, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { limpiarJpeg } from '../utilidades/foto-perfil';
import { WebAccessService } from './web-access.service';

/**
 * Foto de perfil de la web. La persona sale siempre de su sesión, nunca de la petición:
 * nadie puede ver ni cambiar la de otro.
 */
@Injectable()
export class FotoPerfilService {
  private readonly logger = new Logger(FotoPerfilService.name);

  constructor(private readonly access: WebAccessService, private readonly config: ConfigService) {}

  /** null = no tiene foto. */
  async leer(cookie: unknown): Promise<Buffer | null> {
    const ruta = await this.ruta(cookie);
    if (!ruta) return null;
    return readFile(ruta).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw this.fallo('leer', error);
    });
  }

  async guardar(cookie: unknown, contenido: unknown): Promise<void> {
    const ruta = this.exigir(await this.ruta(cookie));
    const foto = limpiarJpeg(contenido);
    if (!foto) throw new BadRequestException('Solo se aceptan fotos JPG.');
    const temporal = `${ruta}.${randomUUID()}.tmp`;
    try {
      await mkdir(this.carpeta(), { recursive: true });
      await writeFile(temporal, foto, { flush: true });
      await rename(temporal, ruta);
    } catch (error) {
      await rm(temporal, { force: true }).catch(() => undefined);
      throw this.fallo('guardar', error);
    }
  }

  async quitar(cookie: unknown): Promise<void> {
    const ruta = this.exigir(await this.ruta(cookie));
    await rm(ruta, { force: true }).catch((error: unknown) => { throw this.fallo('quitar', error); });
  }

  private carpeta(): string {
    return this.config.get<string>('perfil.photosDir', '');
  }

  /** El nombre es una huella del usuario: no revela de quién es ni admite rutas. null = falta configurar la carpeta. */
  private async ruta(cookie: unknown): Promise<string | null> {
    const user = await this.access.current(cookie);
    if (!user) throw new UnauthorizedException('Inicia sesión para continuar.');
    const carpeta = this.carpeta();
    if (!isAbsolute(carpeta)) return null;
    return join(carpeta, `${createHash('sha256').update(user.username.trim().toLowerCase()).digest('hex')}.jpg`);
  }

  private exigir(ruta: string | null): string {
    if (ruta) return ruta;
    this.logger.error('Falta PERFIL_FOTOS_DIR (ruta completa) en la configuración.');
    throw new ServiceUnavailableException('El servidor aún no puede guardar fotos de perfil.');
  }

  private fallo(accion: string, error: unknown): ServiceUnavailableException {
    this.logger.error(`No se pudo ${accion} la foto de perfil: ${(error as NodeJS.ErrnoException).code ?? 'error'}`);
    return new ServiceUnavailableException(`No se pudo ${accion} la foto. Intenta de nuevo.`);
  }
}
