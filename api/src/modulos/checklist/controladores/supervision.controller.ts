import { Body, Controller, Get, Header, Headers, HttpCode, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { SupervisionService } from '../servicios/supervision.service';

@ApiTags('mobile')
@Controller('mobile/checklist/supervision')
export class SupervisionController {
  constructor(private readonly supervision: SupervisionService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Checklists pendientes de conformidad o ya firmados (rol supervisor)' })
  listar(@Query('estado') estado?: string, @Headers('authorization') authorization?: string) {
    return this.supervision.listar(estado, authorization);
  }

  @Get('detalle')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Un checklist completo para revisarlo (rol supervisor)' })
  detalle(
    @Query('celular') celular?: string, @Query('inspeccion') inspeccion?: string, @Headers('authorization') authorization?: string,
  ) {
    return this.supervision.detalle(celular, inspeccion, authorization);
  }

  @Get('foto')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 900, ttl: 60_000 } })
  @ApiOperation({ summary: 'Una fotografía del checklist (rol supervisor)' })
  async foto(
    @Query('celular') celular?: string, @Query('inspeccion') inspeccion?: string,
    @Query('foto') foto?: string, @Headers('authorization') authorization?: string,
  ) {
    return new StreamableFile(await this.supervision.foto(celular, inspeccion, foto, authorization), { type: 'image/jpeg' });
  }

  @Post('conformidad')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Firmar la conformidad de un checklist (rol supervisor)' })
  firmar(
    @Body() body: unknown, @Query('celular') celular?: string, @Query('inspeccion') inspeccion?: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.supervision.firmar(celular, inspeccion, body, authorization);
  }
}
