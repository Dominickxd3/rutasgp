import { Module } from '@nestjs/common';

import { ChecklistController } from './controladores/checklist.controller';
import { CarpetaService } from './servicios/carpeta.service';
import { InspeccionesService } from './servicios/inspecciones.service';
import { PersonalService } from './servicios/personal.service';

@Module({ controllers: [ChecklistController], providers: [PersonalService, InspeccionesService, CarpetaService] })
export class ChecklistModule {}
