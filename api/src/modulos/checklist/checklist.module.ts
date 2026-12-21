import { Module } from '@nestjs/common';

import { ChecklistController } from './controladores/checklist.controller';
import { InspeccionesService } from './servicios/inspecciones.service';
import { PersonalService } from './servicios/personal.service';

@Module({ controllers: [ChecklistController], providers: [PersonalService, InspeccionesService] })
export class ChecklistModule {}
