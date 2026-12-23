import { Module } from '@nestjs/common';

import { GeofencesModule } from '../geocercas/geofences.module';
import { MobileAuthModule } from '../accesoMovil/mobile-auth.module';
import { ClientGeofencesModule } from '../geocercasClientes/client-geofences.module';
import { RoadMatchingModule } from '../ajusteVial/road-matching.module';
import { EntregasController } from './controladores/entregas.controller';
import { MobileDeviceController } from './controladores/mobile-device.controller';
import { DespachoCelularService } from './servicios/despacho-celular.service';
import { EvidenciasEntregaService } from './servicios/evidencias-entrega.service';
import { MobileDeviceService } from './servicios/mobile-device.service';
import { MobileEventsService } from './servicios/mobile-events.service';
import { MobileTrackingService } from './servicios/mobile-tracking.service';
import { MobileDiagnosticsService } from './servicios/mobile-diagnostics.service';
import { PhoneCompanionService } from './servicios/phone-companion.service';
import { MobileDeliveriesService } from './servicios/mobile-deliveries.service';
import { RoadPrewarmService } from './servicios/road-prewarm.service';

@Module({
  imports: [RoadMatchingModule, GeofencesModule, ClientGeofencesModule, MobileAuthModule],
  controllers: [EntregasController, MobileDeviceController],
  providers: [DespachoCelularService, EvidenciasEntregaService, MobileDeviceService, MobileEventsService, MobileTrackingService, PhoneCompanionService, MobileDeliveriesService, MobileDiagnosticsService, RoadPrewarmService],
})
export class MobileDeviceModule {}
