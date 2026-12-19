import { BadRequestException, Controller, Get, Header, Param, ParseIntPipe, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';

import { GoogleTilesService } from '../servicios/google-tiles.service';
import { MapProviderService } from '../servicios/map-provider.service';
import { MapUsageService } from '../servicios/map-usage.service';
import type { GoogleMapType } from '../tipos/map-provider.types';

const MAX_ZOOM = 22;

function parseType(value: string): GoogleMapType {
  if (value !== 'roadmap' && value !== 'satellite') throw new BadRequestException('Tipo de mapa no válido.');
  return value;
}

function parseCoordinate(value: string | undefined, limit: number): number {
  const number = value?.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(number) || Math.abs(number) > limit) throw new BadRequestException('Zona del mapa no válida.');
  return number;
}

@ApiTags('maps')
@ApiSecurity('api-key')
@Controller('maps')
export class MapsController {
  constructor(
    private readonly providers: MapProviderService,
    private readonly google: GoogleTilesService,
    private readonly usage: MapUsageService,
  ) {}

  @Get('providers')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Mapas que se pueden elegir y motivo si alguno no está disponible' })
  list() {
    return this.providers.list();
  }

  @Get('usage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Imágenes pedidas a Google hoy y este mes' })
  consumption() {
    return this.usage.current;
  }

  // Un mapa pide decenas de imágenes a la vez: lo limita el control de consumo, no el de peticiones.
  @SkipThrottle()
  @Get('google/:type/tiles/:z/:x/:y')
  @ApiOperation({ summary: 'Imagen de Google Maps; la clave no sale del servidor' })
  async tile(
    @Param('type') type: string,
    @Param('z', ParseIntPipe) z: number,
    @Param('x', ParseIntPipe) x: number,
    @Param('y', ParseIntPipe) y: number,
    @Res() reply: FastifyReply,
  ) {
    const size = 2 ** z;
    if (z < 0 || z > MAX_ZOOM || x < 0 || y < 0 || x >= size || y >= size) {
      throw new BadRequestException('Imagen del mapa no válida.');
    }
    const tile = await this.google.tile(parseType(type), z, x, y);
    return reply.header('Cache-Control', tile.cacheControl).type(tile.contentType).send(tile.body);
  }

  @Get('google/:type/attribution')
  @ApiOperation({ summary: 'Derechos de autor que Google exige mostrar para la zona visible' })
  async attribution(@Param('type') type: string, @Query() query: Record<string, string>) {
    const zoom = Math.round(parseCoordinate(query.zoom, MAX_ZOOM));
    return {
      copyright: await this.google.attribution(parseType(type), zoom, {
        north: parseCoordinate(query.north, 90),
        south: parseCoordinate(query.south, 90),
        east: parseCoordinate(query.east, 180),
        west: parseCoordinate(query.west, 180),
      }),
    };
  }
}
