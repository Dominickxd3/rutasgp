import { Body, Controller, Get, Header, Headers, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';
import { sesionCelular } from '../../checklist/utilidades/sesion';
import { MobileStopsService } from '../servicios/mobile-stops.service';
import { parseStops } from '../validaciones/mobile-stops.validation';

@ApiTags('paradas')
@Controller()
export class ParadasController {
  constructor(private readonly stops: MobileStopsService, private readonly config: ConfigService) {}

  @Post('mobile/stops/batch')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Recibir las paradas de más de 10 minutos con su motivo, o la razón por la que no se pidió' })
  recibir(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    const session = sesionCelular(authorization, this.config.get<string>('auth.secret', ''));
    return this.stops.ingest(parseStops(body, session.deviceId), session.sub);
  }

  @Get('long-stops')
  @UseGuards(AdministradorGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Paradas de más de 10 minutos de un rango de jornadas: dónde, cuánto, motivo o por qué no se pidió' })
  listar(@Query('from') from?: string, @Query('to') to?: string) {
    return this.stops.list(from, to);
  }
}
