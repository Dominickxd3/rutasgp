import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { GeofenceDetectionService } from '../servicios/geofence-detection.service';
import { PlantMovementsService } from '../servicios/plant-movements.service';
import { GeofencesService } from '../servicios/geofences.service';
import { PlantGeofenceAdminService, type ManagedPlantGeofence } from '../servicios/plant-geofence-admin.service';
import { CambiosService, leerPestana, type AccionCambio } from '../../tiempoReal/tiempo-real.module';
import { parsePlantGeofence } from '../validaciones/plant-geofence.validation';
import { parseUserHeader } from '../../geocercasClientes/validaciones/locations.validation';

function optionalPositiveInt(val: string | undefined): number | undefined {
  if (!val) return undefined;
  const num = Number(val);
  if (!Number.isSafeInteger(num) || num < 1) {
    throw new BadRequestException('El ID debe ser un entero positivo.');
  }
  return num;
}

function optionalDate(val: string | undefined): Date | undefined {
  if (!val) return undefined;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException('Formato de fecha inválido.');
  }
  return d;
}

@ApiTags('geofences')
@ApiSecurity('api-key')
@Controller('geofences')
export class GeofencesController {
  constructor(
    private readonly geofencesService: GeofencesService,
    private readonly detection: GeofenceDetectionService,
    private readonly movements: PlantMovementsService,
    private readonly admin: PlantGeofenceAdminService,
    private readonly cambios: CambiosService,
  ) {}

  @Get('sedes')
  @ApiOperation({ summary: 'Sedes activas (para asignar geocercas)' })
  getSedes() {
    return this.admin.sedes();
  }

  @Get('manage')
  @ApiOperation({ summary: 'Geocercas de sede, activas e inactivas' })
  listManaged() {
    return this.admin.list();
  }

  @Post('manage')
  @ApiOperation({ summary: 'Crea una geocerca de sede (se guarda como polígono)' })
  async create(@Body() body: unknown, @Headers('x-usuario') user?: string, @Headers('x-pestana') tab?: string) {
    return this.avisar('CREAR', await this.admin.create(parsePlantGeofence(body), parseUserHeader(user)), user, tab);
  }

  @Put('manage/:id')
  @ApiOperation({ summary: 'Modifica una geocerca de sede' })
  async update(@Param('id') id: string, @Body() body: unknown, @Headers('x-usuario') user?: string, @Headers('x-pestana') tab?: string) {
    return this.avisar('MODIFICAR', await this.admin.update(id, parsePlantGeofence(body), parseUserHeader(user)), user, tab);
  }

  @Put('manage/:id/active')
  @ApiOperation({ summary: 'Activa o desactiva una geocerca de sede (no se borra)' })
  async setActive(@Param('id') id: string, @Body() body: { active?: unknown }, @Headers('x-usuario') user?: string, @Headers('x-pestana') tab?: string) {
    const active = body?.active === true;
    return this.avisar(active ? 'ACTIVAR' : 'DESACTIVAR', await this.admin.setActive(id, active, parseUserHeader(user)), user, tab);
  }

  /** Las demás webs abiertas reciben el cambio al momento. */
  private avisar(accion: AccionCambio, sede: ManagedPlantGeofence, user?: string, tab?: string): ManagedPlantGeofence {
    this.cambios.publicar({ tema: 'sedes', accion, id: sede.id, nombre: sede.name, usuario: parseUserHeader(user), pestana: leerPestana(tab) });
    return sede;
  }

  @Get()
  @ApiOperation({ summary: 'Listado de geocercas activas agrupadas por sede' })
  getActiveGeofences() {
    return this.geofencesService.getActiveGeofences();
  }

  @Get('events')
  @ApiOperation({
    summary: 'Eventos persistidos de entrada y salida de geocercas/sedes',
  })
  getEvents(
    @Query('vehicleId') vehicleId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.geofencesService.getEvents(
      optionalPositiveInt(vehicleId),
      optionalDate(from),
      optionalDate(to),
      optionalPositiveInt(limit) ?? 200,
    );
  }

  @Get('plant-movements')
  @ApiOperation({ summary: 'Salidas y retornos a planta de camiones y celulares (solo lectura)' })
  getPlantMovements(@Query('from') from?: string, @Query('to') to?: string) {
    const start = optionalDate(from);
    const end = optionalDate(to) ?? new Date();
    if (!start || start >= end || end.getTime() - start.getTime() > 3 * 86_400_000) {
      throw new BadRequestException('Indica un rango de hasta 3 días.');
    }
    return this.movements.list(start, end);
  }

  @Post('sync-historical')
  @ApiOperation({
    summary:
      'Sincroniza retroactivamente los eventos de geocerca evaluando el historial GPS',
  })
  syncHistorical(@Query('vehicleId') vehicleId?: string) {
    return this.detection.syncHistoricalEvents(
      optionalPositiveInt(vehicleId),
    );
  }
}
