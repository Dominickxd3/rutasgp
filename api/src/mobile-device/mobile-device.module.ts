import { Module } from '@nestjs/common';

import { GeofencesModule } from '../geofences/geofences.module';
import { MobileAuthModule } from '../mobile-auth/mobile-auth.module';
import { ClientGeofencesModule } from '../client-geofences/client-geofences.module';
import { OsrmService } from '../history/osrm.service';
import { MobileDeviceController } from './mobile-device.controller';
import { MobileDeviceService } from './mobile-device.service';
import { MobileDeliveriesService } from './mobile-deliveries.service';

@Module({
  imports: [GeofencesModule, ClientGeofencesModule, MobileAuthModule],
  controllers: [MobileDeviceController],
  // Mismo map matching de Historial, para que el recorrido siga las calles
  providers: [MobileDeviceService, MobileDeliveriesService, OsrmService],
})
export class MobileDeviceModule {}
