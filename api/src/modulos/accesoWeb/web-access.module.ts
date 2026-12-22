import { Module } from '@nestjs/common';

import { MobileAuthModule } from '../accesoMovil/mobile-auth.module';
import { FotoPerfilController } from './controladores/foto-perfil.controller';
import { WebAccessController } from './controladores/web-access.controller';
import { FotoPerfilService } from './servicios/foto-perfil.service';
import { WebAccessService } from './servicios/web-access.service';
import { WebGoogleService } from './servicios/web-google.service';
import { WebUsersService } from './servicios/web-users.service';

@Module({
  imports: [MobileAuthModule],
  controllers: [WebAccessController, FotoPerfilController],
  providers: [WebAccessService, WebUsersService, WebGoogleService, FotoPerfilService],
})
export class WebAccessModule {}
