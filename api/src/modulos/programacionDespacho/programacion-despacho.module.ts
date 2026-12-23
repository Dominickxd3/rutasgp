import { Module } from '@nestjs/common';

import { ProgramacionController } from './controladores/programacion.controller';
import { PersonalDespachoService } from './servicios/personal-despacho.service';
import { ProgramacionService } from './servicios/programacion.service';

@Module({ controllers: [ProgramacionController], providers: [ProgramacionService, PersonalDespachoService] })
export class ProgramacionDespachoModule {}
