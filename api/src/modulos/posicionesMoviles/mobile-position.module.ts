import { Module } from '@nestjs/common';

import { GeofencesModule } from '../geocercas/geofences.module';
import { TripsModule } from '../recorridos/trips.module';
import { MobilePositionController } from './controladores/mobile-position.controller';
import { MobilePositionService } from './servicios/mobile-position.service';

@Module({
  imports: [GeofencesModule, TripsModule],
  controllers: [MobilePositionController],
  providers: [MobilePositionService],
})
export class MobilePositionModule {}
