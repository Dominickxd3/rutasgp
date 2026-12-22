import { Module } from '@nestjs/common';

import { ChecklistController } from './controladores/checklist.controller';
import { ConsultaController } from './controladores/consulta.controller';
import { SupervisionController } from './controladores/supervision.controller';
import { CarpetaService } from './servicios/carpeta.service';
import { ConsultaService } from './servicios/consulta.service';
import { InspeccionesService } from './servicios/inspecciones.service';
import { PersonalService } from './servicios/personal.service';
import { SupervisionService } from './servicios/supervision.service';

// Lo que otros módulos pueden usar de este.
export { ConsultaService } from './servicios/consulta.service';

@Module({
  controllers: [ChecklistController, ConsultaController, SupervisionController],
  providers: [PersonalService, InspeccionesService, CarpetaService, ConsultaService, SupervisionService],
  exports: [ConsultaService],
})
export class ChecklistModule {}
