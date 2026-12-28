import { Body, Controller, Get, Header, Headers, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { ParaConsulta } from '../../../comun/decoradores/para-consulta.decorator';
import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';
import { ConsumoMapasService } from '../servicios/consumo-mapas.service';
import { leerClave, leerConsulta } from '../validaciones/consumo.validation';

@ApiTags('maps')
@Controller('maps/consumption')
export class ConsumoMapasController {
  constructor(private readonly consumo: ConsumoMapasService) {}

  @Post('count')
  @HttpCode(204)
  @ParaConsulta()
  @ApiOperation({ summary: 'Anota una consulta hecha a Google Maps desde el navegador' })
  async sumar(@Body() body: unknown) {
    const { servicio, rechazada } = leerConsulta(body);
    await this.consumo.sumar(servicio, rechazada);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @UseGuards(AdministradorGuard)
  @ApiOperation({ summary: 'Consumo de Google Maps de hoy, del mes y por día. Solo administradores' })
  resumen() {
    return this.consumo.resumen();
  }

  @Post('key')
  @HttpCode(204)
  @UseGuards(AdministradorGuard)
  @ApiOperation({ summary: 'Cambia la clave de Google Maps. Solo administradores' })
  async cambiar(@Body() body: unknown, @Headers('x-usuario') autor = '') {
    await this.consumo.cambiarClave(leerClave(body), autor);
  }
}
