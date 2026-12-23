import { Module } from '@nestjs/common';

import { ProgramacionController } from './controladores/programacion.controller';
import { OrdenCamionService } from './servicios/orden-camion.service';
import { PersonalDespachoService } from './servicios/personal-despacho.service';
import { ProgramacionService } from './servicios/programacion.service';

@Module({ controllers: [ProgramacionController], providers: [ProgramacionService, PersonalDespachoService, OrdenCamionService], exports: [OrdenCamionService] })
export class ProgramacionDespachoModule {}
