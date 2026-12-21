import { BadRequestException, Body, Controller, Get, Header, Headers, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { parseUserHeader } from '../../geocercasClientes/validaciones/locations.validation';
import { MapStylesService } from '../servicios/map-styles.service';
import { isMapStyleCategory, normalizeHex } from '../utilidades/map-styles';

@ApiTags('geofences')
@ApiSecurity('api-key')
@Controller('map-styles')
export class MapStylesController {
  constructor(private readonly service: MapStylesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Colores por categoría de ubicación (Estilos del mapa)' })
  get() {
    return this.service.get();
  }

  @Put(':category')
  @ApiOperation({ summary: 'Cambia el color de una categoría para todos los usuarios' })
  set(@Param('category') category: string, @Body() body: { color?: unknown }, @Headers('x-usuario') user?: string) {
    if (!isMapStyleCategory(category)) throw new BadRequestException('Categoría no válida.');
    const color = normalizeHex(body?.color);
    if (!color) throw new BadRequestException('El color debe tener el formato #RRGGBB.');
    return this.service.set(category, color, parseUserHeader(user));
  }
}
