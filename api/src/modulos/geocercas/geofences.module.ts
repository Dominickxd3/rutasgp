import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../baseDatos/database.module';
import { GeofencesController } from './controladores/geofences.controller';
import { GeofenceDetectionService } from './servicios/geofence-detection.service';
import { PlantMovementsService } from './servicios/plant-movements.service';
import { GeofencesService } from './servicios/geofences.service';

@Module({
  imports: [DatabaseModule],
  controllers: [GeofencesController],
  providers: [PlantMovementsService, GeofencesService, GeofenceDetectionService],
  exports: [GeofencesService, GeofenceDetectionService],
})
export class GeofencesModule {}
