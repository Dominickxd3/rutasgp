import { Module } from '@nestjs/common';

import { ClientGeofencesController } from './client-geofences.controller';
import { ClientGeofencesService } from './client-geofences.service';

@Module({
  controllers: [ClientGeofencesController],
  providers: [ClientGeofencesService],
  exports: [ClientGeofencesService],
})
export class ClientGeofencesModule {}
