import { Module } from '@nestjs/common';

import { PuntosEntregaController } from './controladores/puntos-entrega.controller';
import { PuntosEntregaService } from './servicios/puntos-entrega.service';
import { VigilarPuntosService } from './servicios/vigilar-puntos.service';

export { PuntosEntregaService };
export type { PuntoResuelto } from './tipos/punto-entrega.types';

@Module({ controllers: [PuntosEntregaController], providers: [PuntosEntregaService, VigilarPuntosService], exports: [PuntosEntregaService] })
export class PuntosEntregaModule {}
