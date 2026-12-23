import { Body, Controller, Get, Header, Headers, HttpCode, Param, Post, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';
import { EvidenciasEntregaService } from '../servicios/evidencias-entrega.service';

@ApiTags('entregas')
@Controller()
export class EntregasController {
  constructor(private readonly evidencias: EvidenciasEntregaService) {}

  @Post('mobile/deliveries/photos')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 900, ttl: 60_000 } })
  @ApiOperation({ summary: 'Recibir una fotografía o la firma (JPEG) de una entrega ya recibida' })
  recibir(
    @Body() contenido: unknown, @Query('entrega') entrega?: string, @Query('foto') foto?: string,
    @Query('tipo') tipo?: string, @Headers('authorization') authorization?: string,
  ) {
    return this.evidencias.recibir(entrega, foto, tipo, contenido, authorization);
  }

  @Get('deliveries')
  @UseGuards(AdministradorGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Entregas de un rango de jornadas: ubicación, distancia a la geocerca del cliente y fotos' })
  listar(@Query('from') from?: string, @Query('to') to?: string) {
    return this.evidencias.listar(from, to);
  }

  @Get('deliveries/:id/pdf')
  @UseGuards(AdministradorGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'La constancia de la entrega en PDF' })
  async pdf(@Param('id') id: string) {
    const { name, content } = await this.evidencias.pdf(id);
    return new StreamableFile(content, { type: 'application/pdf', disposition: `attachment; filename*=UTF-8''${encodeURIComponent(name)}` });
  }

  @Get('deliveries/:id/photos/:photo')
  @UseGuards(AdministradorGuard)
  @Throttle({ default: { limit: 900, ttl: 60_000 } })
  @Header('Cache-Control', 'private, max-age=3600')
  @ApiOperation({ summary: 'Una fotografía o la firma de la entrega' })
  async foto(@Param('id') id: string, @Param('photo') photo: string) {
    return new StreamableFile(await this.evidencias.foto(id, photo), { type: 'image/jpeg' });
  }
}
