import { Module } from '@nestjs/common';

import { ChecklistModule } from '../checklist/checklist.module';
import { NotificationsController } from './controladores/notifications.controller';
import { NotificationsService } from './servicios/notifications.service';

@Module({ imports: [ChecklistModule], controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
