import { Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { readWebSession } from '../../../comun/autenticacion/web-session';
import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';
import { OrdenCamionService } from '../servicios/orden-camion.service';
import { PersonalDespachoService } from '../servicios/personal-despacho.service';
import { ProgramacionService } from '../servicios/programacion.service';
import { leerCamion, leerConfirmacion, leerFecha, leerIdOrden, leerIdSalida, leerSalida, leerVehiculo } from '../validaciones/programacion.validation';

/** Programación de salidas desde la web. Quien entra con «Solo consulta» la ve, pero no la cambia. */
@ApiTags('orders')
@Controller('orders/schedule')
export class ProgramacionController {
  constructor(
    private readonly programacion: ProgramacionService,
    private readonly personal: PersonalDespachoService,
    private readonly ordenes: OrdenCamionService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Orden de despacho de un día, sus salidas programadas y las que detectó el GPS' })
  leer(@Query('date') date?: string) {
    return this.programacion.leer(leerFecha(date));
  }

  @Get('people')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Choferes y auxiliares activos de Distribución' })
  personas(@Headers('cookie') cookie?: string) {
    this.autor(cookie);
    return this.personal.listar();
  }

  @Get('history')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Últimas salidas programadas de un camión, con las horas reales de la geocerca' })
  historial(@Query('vehicleId') vehicleId?: string) {
    return this.programacion.historial(leerVehiculo(vehicleId));
  }

  @Post('departure')
  @HttpCode(204)
  async guardar(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    await this.programacion.guardar(leerSalida(body), this.autor(cookie));
  }

  @Post('remove')
  @HttpCode(204)
  async quitar(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    const { date, vehicleId } = leerCamion(body);
    await this.programacion.quitar(date, vehicleId, leerIdSalida(body), this.autor(cookie));
  }

  @Post('confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Genera una orden de despacho por cada salida y cierra sus pedidos' })
  async confirmar(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    const { date, trucks } = leerConfirmacion(body);
    return this.ordenes.generar(date, trucks, this.autor(cookie));
  }

  @Post('reopen')
  @HttpCode(204)
  @UseGuards(AdministradorGuard)
  @ApiOperation({ summary: 'Reabre una salida para poder cambiarla. Solo administradores, para casos excepcionales' })
  async reabrir(@Body() body: unknown, @Headers('cookie') cookie?: string) {
    await this.ordenes.reabrir(leerIdOrden(body), this.autor(cookie));
  }

  /** Queda registrado quién programó: la clave de la API sola no alcanza. */
  private autor(cookie?: string): string {
    const session = readWebSession(cookie, this.config.get<string>('auth.secret', ''));
    if (!session) throw new ForbiddenException('Ingrese a la web para programar despachos.');
    return session.name || session.username;
  }
}
