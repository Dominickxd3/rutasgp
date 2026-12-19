import { Module } from '@nestjs/common';

import { FleetModule } from '../flota/fleet.module';
import { GeofencesModule } from '../geocercas/geofences.module';
import { TripsModule } from '../recorridos/trips.module';
import { GpsCollectorService } from './servicios/gps-collector.service';

@Module({
  imports: [FleetModule, GeofencesModule, TripsModule],
  providers: [GpsCollectorService],
})
export class CollectionModule {}

