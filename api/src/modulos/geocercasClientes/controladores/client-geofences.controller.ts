import { Body, Controller, Delete, Get, Header, HttpCode, Param, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { ClientGeofencesService } from '../servicios/client-geofences.service';
import { parseClientGeofence, parseGeofenceId } from '../validaciones/client-geofences.validation';

@ApiTags('geofences')
@ApiSecurity('api-key')
@Controller('client-geofences')
export class ClientGeofencesController {
  constructor(private readonly service: ClientGeofencesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Geocercas de clientes activas' })
  list() {
    return this.service.list();
  }

  @Get('customers')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Buscar clientes en ERP_Clientes (copia local del ERP)' })
  customers(@Query('q') query = '') {
    return query.trim().length < 2 ? [] : this.service.searchCustomers(query.slice(0, 80));
  }

  @Put(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Crear o actualizar la geocerca de un cliente' })
  async upsert(@Param('id') id: string, @Body() body: unknown) {
    await this.service.upsert(parseGeofenceId(id), parseClientGeofence(body));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Desactivar la geocerca de un cliente' })
  async remove(@Param('id') id: string) {
    await this.service.remove(parseGeofenceId(id));
  }
}
