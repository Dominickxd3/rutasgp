import { Body, Controller, Header, Headers, HttpCode, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { InspeccionesService } from '../servicios/inspecciones.service';
import { PersonalService } from '../servicios/personal.service';

@ApiTags('mobile')
@Controller('mobile/checklist')
export class ChecklistController {
  constructor(
    private readonly personal: PersonalService,
    private readonly inspecciones: InspeccionesService,
  ) {}

  /** POST y no GET: el DNI no debe quedar en la dirección ni en los registros de acceso. */
  @Post('personal')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Identificar por DNI a quien realiza el checklist (solo COM DISTRIBUCION - 2020)' })
  identificar(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.personal.identificar(body, authorization);
  }

  @Post('inspecciones')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Recibir una inspección cerrada; responde qué fotografías faltan' })
  recibir(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.inspecciones.recibir(body, authorization);
  }

  /** Cada inspección trae unas 24 fotos, una por petición. */
  @Post('fotos')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 900, ttl: 60_000 } })
  @ApiOperation({ summary: 'Recibir una fotografía JPEG de una inspección' })
  recibirFoto(
    @Body() contenido: unknown,
    @Query('inspeccion') inspeccion?: string,
    @Query('foto') foto?: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.inspecciones.recibirFoto(inspeccion, foto, contenido, authorization);
  }
}
