import { Module } from '@nestjs/common';

import { ClientGeofencesController } from './controladores/client-geofences.controller';
import { ClientGeofencesService } from './servicios/client-geofences.service';

@Module({
  controllers: [ClientGeofencesController],
  providers: [ClientGeofencesService],
  exports: [ClientGeofencesService],
})
export class ClientGeofencesModule {}
