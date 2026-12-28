import { Module } from '@nestjs/common';

import { MobileAuthModule } from '../accesoMovil/mobile-auth.module';
import { ProgramacionDespachoModule } from '../programacionDespacho/programacion-despacho.module';
import { TrasbordosCelularController } from './controladores/trasbordos-celular.controller';
import { TrasbordosController } from './controladores/trasbordos.controller';
import { EvidenciasTrasbordoService } from './servicios/evidencias-trasbordo.service';
import { TrasbordosService } from './servicios/trasbordos.service';

// Lo que otros módulos pueden usar de este.
export { TrasbordosService };
export type { TrasbordoCelular, TrasbordosDelCamion } from './tipos/trasbordo.types';

@Module({
  imports: [MobileAuthModule, ProgramacionDespachoModule],
  controllers: [TrasbordosController, TrasbordosCelularController],
  providers: [TrasbordosService, EvidenciasTrasbordoService],
  exports: [TrasbordosService],
})
export class TrasbordosModule {}
