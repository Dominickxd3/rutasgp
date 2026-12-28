import { Body, Controller, Header, Headers, HttpCode, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { leerUuid } from '../../checklist/checklist.module';
import { EvidenciasTrasbordoService } from '../servicios/evidencias-trasbordo.service';
import { leerIdTexto, leerMomento, leerPunto, leerRecepcion, leerTipoFoto } from '../validaciones/trasbordo.validation';

/** Lo que envía la app de los choferes. Repetir un envío no lo duplica. */
@ApiTags('mobile')
@Controller('mobile/transfers')
export class TrasbordosCelularController {
  constructor(private readonly evidencias: EvidenciasTrasbordoService) {}

  @Post('photos')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 900, ttl: 60_000 } })
  @ApiOperation({ summary: 'Fotografía (JPEG) que toma el chofer que entrega o el que recibe' })
  foto(
    @Body() content: unknown, @Query('transfer') transfer?: string, @Query('photo') photo?: string, @Query('type') type?: string,
    @Query('takenAt') takenAt?: string, @Query('lat') lat?: string, @Query('lon') lon?: string, @Headers('authorization') authorization?: string,
  ) {
    return this.evidencias.desdeCelular({ transferId: leerIdTexto(transfer), id: leerUuid(photo, 'Fotografía'), type: leerTipoFoto(type), content,
      takenAt: leerMomento(takenAt), position: leerPunto(lat, lon) }, authorization);
  }

  @Post('confirm')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'El chofer que recibe dice si la mercadería llegó conforme' })
  async confirmar(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    await this.evidencias.confirmar(leerRecepcion(body), authorization);
  }
}
