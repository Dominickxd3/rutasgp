import { Module } from '@nestjs/common';

import { ProgramacionController } from './controladores/programacion.controller';
import { CargasSinOrdenService } from './servicios/cargas-sin-orden.service';
import { OrdenCamionService } from './servicios/orden-camion.service';
import { PersonalDespachoService } from './servicios/personal-despacho.service';
import { ProgramacionService } from './servicios/programacion.service';

export { CargasSinOrdenService };

@Module({ controllers: [ProgramacionController], providers: [ProgramacionService, PersonalDespachoService, OrdenCamionService, CargasSinOrdenService], exports: [OrdenCamionService, CargasSinOrdenService] })
export class ProgramacionDespachoModule {}
