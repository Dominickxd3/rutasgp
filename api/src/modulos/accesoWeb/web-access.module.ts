import { Module } from '@nestjs/common';

import { MobileAuthModule } from '../accesoMovil/mobile-auth.module';
import { WebAccessController } from './controladores/web-access.controller';
import { WebAccessService } from './servicios/web-access.service';
import { WebGoogleService } from './servicios/web-google.service';
import { WebUsersService } from './servicios/web-users.service';

@Module({
  imports: [MobileAuthModule],
  controllers: [WebAccessController],
  providers: [WebAccessService, WebUsersService, WebGoogleService],
})
export class WebAccessModule {}
