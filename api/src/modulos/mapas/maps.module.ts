import { Module } from '@nestjs/common';

import { MapsController } from './controladores/maps.controller';
import { GoogleTilesService } from './servicios/google-tiles.service';
import { MapProviderService } from './servicios/map-provider.service';
import { MapUsageService } from './servicios/map-usage.service';

@Module({
  controllers: [MapsController],
  providers: [GoogleTilesService, MapProviderService, MapUsageService],
})
export class MapsModule {}
