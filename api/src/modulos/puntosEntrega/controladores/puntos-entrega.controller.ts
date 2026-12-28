import { Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Post, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { readWebSession } from '../../../comun/autenticacion/web-session';
import { PuntosEntregaService } from '../servicios/puntos-entrega.service';
import { leerCliente, leerDia, leerEleccion } from '../validaciones/punto-pedido.validation';

@ApiTags('orders')
@Controller('orders/dispatch/points')
export class PuntosEntregaController {
  constructor(private readonly puntos: PuntosEntregaService, private readonly config: ConfigService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Dónde se entrega cada pedido de un día' })
  delDia(@Query('date') date?: string) {
    return this.puntos.delDia(leerDia(date));
  }

  @Get('client')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Puntos de entrega activos de un cliente en GP Comercial' })
  delCliente(@Query('id') id?: string) {
    return this.puntos.delCliente(leerCliente(id));
  }

  @Post('choose')
  @HttpCode(204)
  @ApiOperation({ summary: 'Elige a mano el punto de entrega de uno o varios pedidos del mismo cliente' })
  async elegir(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    const { orders, pointId } = leerEleccion(body);
    const session = readWebSession(cookie, this.config.get<string>('auth.secret', ''));
    if (!session) throw new ForbiddenException('Ingrese a la web para elegir el punto de entrega.');
    await this.puntos.elegir(orders, pointId, session.name || session.username);
  }
}
