import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AccessAuditController } from './controladores/access-audit.controller';
import { AccessAuditService } from './servicios/access-audit.service';
import { AccessValidityService } from './servicios/access-validity.service';
import { SesionVigenteGuard } from './guardias/sesion-vigente.guard';
import { AccountDeviceLinkService } from './servicios/account-device-link.service';
import { AccountDeviceLinksController } from './controladores/account-device-links.controller';
import { MobileAuthController } from './controladores/mobile-auth.controller';
import { MobileAuthService } from './servicios/mobile-auth.service';
import { MobileGoogleAccountsController } from './controladores/mobile-google-accounts.controller';
import { MobileGoogleAccountsService } from './servicios/mobile-google-accounts.service';

// Lo que otros módulos pueden usar de este.
export { AdministradorGuard } from './guardias/administrador.guard';
export { AccessAuditService } from './servicios/access-audit.service';
export { AccessValidityService } from './servicios/access-validity.service';
export type { AutorCambio } from './tipos/access-audit.types';
export { type CuentaGoogle, MobileGoogleAccountsService } from './servicios/mobile-google-accounts.service';

@Module({
  controllers: [MobileAuthController, MobileGoogleAccountsController, AccountDeviceLinksController, AccessAuditController],
  providers: [MobileAuthService, MobileGoogleAccountsService, AccountDeviceLinkService, AccessAuditService, AccessValidityService,
    { provide: APP_GUARD, useClass: SesionVigenteGuard }],
  exports: [AccessAuditService, AccessValidityService, AccountDeviceLinkService, MobileGoogleAccountsService],
})
export class MobileAuthModule {}
