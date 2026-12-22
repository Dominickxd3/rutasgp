import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { MobileAuthModule } from '../accesoMovil/mobile-auth.module';
import { CambiosController } from './controladores/cambios.controller';
import { CambiosInterceptor } from './interceptores/cambios.interceptor';
import { CambiosService } from './servicios/cambios.service';
import { ConectadosService } from './servicios/conectados.service';
import { PresenciaService } from './servicios/presencia.service';

/** Global: cualquier módulo puede publicar lo que cambia. */
@Global()
@Module({
  imports: [MobileAuthModule],
  controllers: [CambiosController],
  providers: [CambiosService, ConectadosService, PresenciaService, { provide: APP_INTERCEPTOR, useClass: CambiosInterceptor }],
  exports: [CambiosService],
})
export class TiempoRealModule {}

export { CambiosService } from './servicios/cambios.service';
export type { AccionCambio } from './tipos/cambio.types';
export { leerPestana } from './utilidades/tema-de-ruta';
