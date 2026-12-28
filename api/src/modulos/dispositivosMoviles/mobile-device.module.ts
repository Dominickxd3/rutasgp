import { Module } from '@nestjs/common';

import { GeofencesModule } from '../geocercas/geofences.module';
import { MobileAuthModule } from '../accesoMovil/mobile-auth.module';
import { ClientGeofencesModule } from '../geocercasClientes/client-geofences.module';
import { PuntosEntregaModule } from '../puntosEntrega/puntos-entrega.module';
import { TrasbordosModule } from '../trasbordos/trasbordos.module';
import { RoadMatchingModule } from '../ajusteVial/road-matching.module';
import { EnlaceApkController } from './controladores/enlace-apk.controller';
import { EntregasController } from './controladores/entregas.controller';
import { MobileDeviceController } from './controladores/mobile-device.controller';
import { ParadasController } from './controladores/paradas.controller';
import { DespachoCelularService } from './servicios/despacho-celular.service';
import { EvidenciasEntregaService } from './servicios/evidencias-entrega.service';
import { MobileDeviceService } from './servicios/mobile-device.service';
import { MobileEventsService } from './servicios/mobile-events.service';
import { MobileTrackingService } from './servicios/mobile-tracking.service';
import { MobileDiagnosticsService } from './servicios/mobile-diagnostics.service';
import { PhoneCompanionService } from './servicios/phone-companion.service';
import { MobileDeliveriesService } from './servicios/mobile-deliveries.service';
import { MobileStopsService } from './servicios/mobile-stops.service';
import { RoadPrewarmService } from './servicios/road-prewarm.service';

export { MobileStopsService };
export { phoneVehicleIdentity } from './utilidades/track-comparison';

@Module({
  imports: [RoadMatchingModule, GeofencesModule, ClientGeofencesModule, MobileAuthModule, PuntosEntregaModule, TrasbordosModule],
  controllers: [EntregasController, MobileDeviceController, EnlaceApkController, ParadasController],
  providers: [DespachoCelularService, EvidenciasEntregaService, MobileDeviceService, MobileEventsService, MobileTrackingService, PhoneCompanionService, MobileDeliveriesService, MobileStopsService, MobileDiagnosticsService, RoadPrewarmService],
  exports: [MobileStopsService],
})
export class MobileDeviceModule {}
