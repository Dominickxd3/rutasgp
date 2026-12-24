import { Module } from '@nestjs/common';

import { ClientGeofencesController } from './controladores/client-geofences.controller';
import { ClientGeofencesService } from './servicios/client-geofences.service';
import { ErpCustomersService } from './servicios/erp-customers.service';
import { EstadoErpService } from './servicios/estado-erp.service';
import { LocationAuditService } from './servicios/location-audit.service';
import { LocationSchemaService } from './servicios/location-schema.service';
import { ZoneActivityService } from './servicios/zone-activity.service';

export { insideZone } from './utilidades/zone-visits';
export { ClientGeofencesService };

@Module({
  controllers: [ClientGeofencesController],
  providers: [ClientGeofencesService, ErpCustomersService, LocationSchemaService, LocationAuditService, ZoneActivityService,
    EstadoErpService],
  exports: [ClientGeofencesService, LocationAuditService],
})
export class ClientGeofencesModule {}
