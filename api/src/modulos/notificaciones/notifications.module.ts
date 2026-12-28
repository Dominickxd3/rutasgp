import { Module } from '@nestjs/common';

import { ChecklistModule } from '../checklist/checklist.module';
import { MobileDeviceModule } from '../dispositivosMoviles/mobile-device.module';
import { GeofencesModule } from '../geocercas/geofences.module';
import { ClientGeofencesModule } from '../geocercasClientes/client-geofences.module';
import { ProgramacionDespachoModule } from '../programacionDespacho/programacion-despacho.module';
import { NotificationsController } from './controladores/notifications.controller';
import { CelularesService } from './servicios/celulares.service';
import { NotificationsService } from './servicios/notifications.service';

@Module({ imports: [ChecklistModule, GeofencesModule, ClientGeofencesModule, MobileDeviceModule, ProgramacionDespachoModule], controllers: [NotificationsController], providers: [NotificationsService, CelularesService] })
export class NotificationsModule {}
