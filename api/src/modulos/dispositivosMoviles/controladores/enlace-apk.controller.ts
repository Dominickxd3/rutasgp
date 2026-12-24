import { Controller, Header, HttpCode, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { DURACION_MS, firmarEnlace, infoApk, RUTA_DESCARGA, versionPublicada } from '../../../servidorWeb/enlace-apk';
import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';

@ApiTags('mobile')
@Controller('mobile/apk-link')
@UseGuards(AdministradorGuard)
export class EnlaceApkController {
  constructor(private readonly config: ConfigService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Crea un enlace de una hora para descargar la aplicación móvil' })
  async crear() {
    const carpeta = process.env.RUTAS_GP_UPDATES_DIR?.trim();
    const secreto = this.config.get<string>('auth.secret', '');
    if (!carpeta || !secreto) throw new ServiceUnavailableException('El servidor no tiene configurada la descarga de la aplicación.');
    const publicada = await versionPublicada(carpeta).catch(() => null);
    const info = publicada && await infoApk(carpeta, publicada.version).catch(() => null);
    if (!publicada || !info) throw new ServiceUnavailableException('No hay ninguna versión de la aplicación publicada.');
    const vence = Date.now() + DURACION_MS;
    return { path: RUTA_DESCARGA + firmarEnlace({ version: info.version, vence }, secreto), expiresAt: new Date(vence).toISOString(),
      versionName: publicada.nombre, bytes: info.bytes, sha256: info.sha256 };
  }
}
