import { Module } from '@nestjs/common';

import { GeofencesModule } from '../geocercas/geofences.module';
import { MobileAuthModule } from '../accesoMovil/mobile-auth.module';
import { ClientGeofencesModule } from '../geocercasClientes/client-geofences.module';
import { RoadMatchingModule } from '../ajusteVial/road-matching.module';
import { MobileDeviceController } from './controladores/mobile-device.controller';
import { MobileDeviceService } from './servicios/mobile-device.service';
import { MobileEventsService } from './servicios/mobile-events.service';
import { MobileTrackingService } from './servicios/mobile-tracking.service';
import { PhoneCompanionService } from './servicios/phone-companion.service';
import { MobileDeliveriesService } from './servicios/mobile-deliveries.service';

@Module({
  imports: [RoadMatchingModule, GeofencesModule, ClientGeofencesModule, MobileAuthModule],
  controllers: [MobileDeviceController],
  providers: [MobileDeviceService, MobileEventsService, MobileTrackingService, PhoneCompanionService, MobileDeliveriesService],
})
export class MobileDeviceModule {}
