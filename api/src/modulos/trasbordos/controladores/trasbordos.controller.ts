import { Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Post, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { readWebSession } from '../../../comun/autenticacion/web-session';
import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';
import { leerUuid } from '../../checklist/checklist.module';
import { EvidenciasTrasbordoService } from '../servicios/evidencias-trasbordo.service';
import { TrasbordosService } from '../servicios/trasbordos.service';
import { leerAnulacion, leerDias, leerIdTexto, leerMarcas, leerMomento, leerTipoFoto, leerTrasbordo } from '../validaciones/trasbordo.validation';

@ApiTags('orders')
@Controller('orders/transfers')
export class TrasbordosController {
  constructor(private readonly trasbordos: TrasbordosService, private readonly evidencias: EvidenciasTrasbordoService, private readonly config: ConfigService) {}

  /** Lleva DNI y nombres de quien recibe: hace falta haber entrado a la web. */
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Trasbordos de un periodo y pedidos marcados para trasbordo' })
  listar(@Query('from') from?: string, @Query('to') to?: string, @Headers('cookie') cookie?: string) {
    this.autor(cookie);
    const { desde, hasta } = leerDias(from, to);
    return this.trasbordos.listar(desde, hasta);
  }

  @Get('distance')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Qué tan lejos estaban dos camiones a una hora' })
  distancia(@Query('a') a?: string, @Query('b') b?: string, @Query('at') at?: string) {
    return this.trasbordos.distancia(leerIdTexto(a), leerIdTexto(b), leerMomento(at) ?? new Date());
  }

  @Post('register')
  @HttpCode(200)
  @ApiOperation({ summary: 'Registra un trasbordo y pasa los pedidos a quien los recibió' })
  registrar(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    return this.trasbordos.registrar(leerTrasbordo(body), this.autor(cookie));
  }

  @Post('cancel')
  @HttpCode(204)
  @UseGuards(AdministradorGuard)
  @ApiOperation({ summary: 'Anula un trasbordo mal registrado; queda en el historial con su motivo' })
  async anular(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    const { id, reason } = leerAnulacion(body);
    await this.trasbordos.anular(id, reason, this.autor(cookie));
  }

  @Post('plan')
  @HttpCode(204)
  @ApiOperation({ summary: 'Antes de salir: qué pedidos van al camión del cliente o a una agencia' })
  async marcar(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    await this.trasbordos.marcar(leerMarcas(body), this.autor(cookie));
  }

  @Post('photo')
  @HttpCode(200)
  @Throttle({ default: { limit: 300, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sube desde la web una fotografía (JPEG) del trasbordo' })
  subir(@Body() content: unknown, @Query('transfer') transfer?: string, @Query('photo') photo?: string, @Query('type') type?: string, @Headers('cookie') cookie?: string) {
    const usuario = this.autor(cookie);
    return this.evidencias.desdeWeb({ transferId: leerIdTexto(transfer), id: leerUuid(photo, 'Fotografía'), type: leerTipoFoto(type), content, takenAt: null, position: null }, usuario);
  }

  @Get('photo')
  @UseGuards(AdministradorGuard)
  @Throttle({ default: { limit: 900, ttl: 60_000 } })
  @Header('Cache-Control', 'private, max-age=3600')
  @ApiOperation({ summary: 'Una fotografía del trasbordo' })
  async foto(@Query('transfer') transfer?: string, @Query('photo') photo?: string) {
    return new StreamableFile(await this.evidencias.foto(leerIdTexto(transfer), leerUuid(photo, 'Fotografía')), { type: 'image/jpeg' });
  }

  /** Queda registrado quién lo hizo: la clave de la API sola no alcanza. */
  private autor(cookie?: string): string {
    const session = readWebSession(cookie, this.config.get<string>('auth.secret', ''));
    if (!session) throw new ForbiddenException('Ingrese a la web para usar los trasbordos.');
    return session.name || session.username;
  }
}
