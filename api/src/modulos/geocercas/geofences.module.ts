import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../baseDatos/database.module';
import { ClientGeofencesModule } from '../geocercasClientes/client-geofences.module';
import { PlantGeofenceAdminService } from './servicios/plant-geofence-admin.service';
import { GeofencesController } from './controladores/geofences.controller';
import { GeofenceDetectionService } from './servicios/geofence-detection.service';
import { PlantMovementsService } from './servicios/plant-movements.service';
import { GeofencesService } from './servicios/geofences.service';

export { isInsideSede } from './utilidades/geofence-geometry';
export { GeofencesService };

@Module({
  imports: [DatabaseModule, ClientGeofencesModule],
  controllers: [GeofencesController],
  providers: [PlantMovementsService, GeofencesService, GeofenceDetectionService, PlantGeofenceAdminService],
  exports: [GeofencesService, GeofenceDetectionService],
})
export class GeofencesModule {}
