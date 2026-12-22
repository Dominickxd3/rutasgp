import { Body, Controller, Delete, Get, Header, Headers, HttpCode, Post, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { Public } from '../../../comun/decoradores/public.decorator';
import { FotoPerfilService } from '../servicios/foto-perfil.service';

/** Público solo para la clave de la API: el servicio exige la sesión de la web y usa a su dueño. */
@ApiTags('acceso')
@Public()
@Controller('acceso/foto')
export class FotoPerfilController {
  constructor(private readonly fotos: FotoPerfilService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Mi foto de perfil (204 si no tengo)' })
  async leer(@Headers('cookie') cookie: string | undefined, @Res({ passthrough: true }) reply: { code(status: number): unknown }) {
    const foto = await this.fotos.leer(cookie);
    if (foto) return new StreamableFile(foto, { type: 'image/jpeg' });
    reply.code(204);
    return undefined;
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Cambiar mi foto de perfil (JPEG)' })
  async guardar(@Body() contenido: unknown, @Headers('cookie') cookie: string | undefined) {
    await this.fotos.guardar(cookie, contenido);
    return { success: true };
  }

  @Delete()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Quitar mi foto de perfil' })
  async quitar(@Headers('cookie') cookie: string | undefined) {
    await this.fotos.quitar(cookie);
    return { success: true };
  }
}
