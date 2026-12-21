import { Module } from '@nestjs/common';

import { MapStylesController } from './controladores/map-styles.controller';
import { MapStylesService } from './servicios/map-styles.service';

/** Estilos del mapa: colores por categoría de ubicación, compartidos por todos los usuarios. */
@Module({
  controllers: [MapStylesController],
  providers: [MapStylesService],
})
export class MapStylesModule {}
