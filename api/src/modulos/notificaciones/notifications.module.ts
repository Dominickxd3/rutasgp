import { Module } from '@nestjs/common';

import { NotificationsController } from './controladores/notifications.controller';
import { NotificationsService } from './servicios/notifications.service';

@Module({ controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
