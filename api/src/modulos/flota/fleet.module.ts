import { Module } from '@nestjs/common';

import { FleetController } from './controladores/fleet.controller';
import { FleetService } from './servicios/fleet.service';
import { ProviderEvidenceService } from './servicios/provider-evidence.service';

@Module({
  controllers: [FleetController],
  providers: [FleetService, ProviderEvidenceService],
  exports: [FleetService],
})
export class FleetModule {}
