import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../baseDatos/database.module';
import { GeofencesModule } from '../geocercas/geofences.module';
import { TripsController } from './controladores/trips.controller';
import { TripAuditService } from './servicios/trip-audit.service';
import { TripConsolidationService } from './servicios/trip-consolidation.service';
import { TripsService } from './servicios/trips.service';

@Module({
  imports: [DatabaseModule, GeofencesModule],
  controllers: [TripsController],
  providers: [TripsService, TripConsolidationService, TripAuditService],
  exports: [TripConsolidationService, TripsService],
})
export class TripsModule {}
