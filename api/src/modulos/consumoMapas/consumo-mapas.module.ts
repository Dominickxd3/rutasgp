import { Module } from '@nestjs/common';

import { ConsumoMapasController } from './controladores/consumo-mapas.controller';
import { ClaveMapaService } from './servicios/clave-mapa.service';
import { ConsumoMapasService } from './servicios/consumo-mapas.service';

@Module({ controllers: [ConsumoMapasController], providers: [ClaveMapaService, ConsumoMapasService] })
export class ConsumoMapasModule {}
