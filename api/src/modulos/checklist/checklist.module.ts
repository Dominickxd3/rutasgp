import { Module } from '@nestjs/common';

import { ChecklistController } from './controladores/checklist.controller';
import { SupervisionController } from './controladores/supervision.controller';
import { CarpetaService } from './servicios/carpeta.service';
import { InspeccionesService } from './servicios/inspecciones.service';
import { PersonalService } from './servicios/personal.service';
import { SupervisionService } from './servicios/supervision.service';

@Module({
  controllers: [ChecklistController, SupervisionController],
  providers: [PersonalService, InspeccionesService, CarpetaService, SupervisionService],
})
export class ChecklistModule {}
