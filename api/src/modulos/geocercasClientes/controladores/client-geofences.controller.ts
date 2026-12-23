import { Body, Controller, Delete, Get, Header, Headers, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { CambiosService, leerPestana } from '../../tiempoReal/tiempo-real.module';
import { ClientGeofencesService } from '../servicios/client-geofences.service';
import { ErpCustomersService } from '../servicios/erp-customers.service';
import { LocationAuditService } from '../servicios/location-audit.service';
import { ZoneActivityService } from '../servicios/zone-activity.service';
import { parseClientGeofence, parseCustomerId, parseGeofenceId } from '../validaciones/client-geofences.validation';
import { parseImport, parseLimaDay, parseUserHeader } from '../validaciones/locations.validation';

@ApiTags('geofences')
@ApiSecurity('api-key')
@Controller('client-geofences')
export class ClientGeofencesController {
  constructor(
    private readonly service: ClientGeofencesService,
    private readonly audit: LocationAuditService,
    private readonly activity: ZoneActivityService,
    private readonly erp: ErpCustomersService,
    private readonly cambios: CambiosService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Geocercas activas: de clientes, o también zonas con kind=all' })
  list(@Query('kind') kind?: string) {
    return this.service.list(kind === 'all' ? ['cliente', 'zona'] : ['cliente']);
  }

  @Get('directory')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Directorio de ubicaciones, incluidas las desactivadas' })
  async directory() {
    const result = await this.service.directory();
    const names = await this.service.customerNames(
      result.locations.flatMap((location) => (location.clienteId ? [location.clienteId] : [])));
    return { ...result, customers: names };
  }

  @Get('customers')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Buscar clientes en el maestro de analíticas del ERP (solo lectura)' })
  customers(@Query('q') query = '') {
    return this.erp.search(query.slice(0, 80));
  }

  @Get('customers/:id/addresses')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Direcciones de un cliente en el ERP (solo lectura)' })
  customerAddresses(@Param('id', ParseIntPipe) id: number) {
    return this.erp.direcciones(parseCustomerId(id));
  }

  @Get('ubigeos')
  @ApiOperation({ summary: 'Departamentos, provincias y distritos del catálogo del ERP (solo lectura)' })
  ubigeos() {
    return this.erp.ubigeos();
  }

  @Post('import')
  @ApiOperation({ summary: 'Importar ubicaciones en bloque (todas o ninguna)' })
  async importMany(@Body() body: unknown, @Headers('x-usuario') user?: string, @Headers('x-pestana') tab?: string) {
    const result = await this.service.importMany(parseImport(body), parseUserHeader(user));
    this.cambios.publicar({ tema: 'geocercas', accion: 'IMPORTAR', nombre: String(result.created), usuario: parseUserHeader(user), pestana: leerPestana(tab) });
    return result;
  }

  @Get(':id/audit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Historial de cambios de una ubicación' })
  auditTrail(@Param('id') id: string) {
    return this.audit.list(parseGeofenceId(id));
  }

  @Get(':id/activity')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Entradas, salidas y permanencia de vehículos en un día (desde lecturas GPS)' })
  zoneActivity(@Param('id') id: string, @Query('date') date?: string) {
    return this.activity.activity(parseGeofenceId(id), parseLimaDay(date));
  }

  @Put(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Crear, actualizar o reactivar una ubicación' })
  async upsert(@Param('id') id: string, @Body() body: unknown, @Headers('x-usuario') user?: string, @Headers('x-pestana') tab?: string) {
    const input = parseClientGeofence(body);
    const accion = await this.service.upsert(parseGeofenceId(id), input, parseUserHeader(user));
    if (accion) this.cambios.publicar({ tema: 'geocercas', accion, id, nombre: input.name, usuario: parseUserHeader(user), pestana: leerPestana(tab) });
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Desactivar una ubicación (no se borra)' })
  async remove(@Param('id') id: string, @Headers('x-usuario') user?: string, @Headers('x-pestana') tab?: string) {
    const nombre = await this.service.remove(parseGeofenceId(id), parseUserHeader(user));
    if (nombre) this.cambios.publicar({ tema: 'geocercas', accion: 'DESACTIVAR', id, nombre, usuario: parseUserHeader(user), pestana: leerPestana(tab) });
  }
}
