import { Module } from '@nestjs/common';

import { AccountDeviceLinkService } from './servicios/account-device-link.service';
import { AccountDeviceLinksController } from './controladores/account-device-links.controller';
import { MobileAuthController } from './controladores/mobile-auth.controller';
import { MobileAuthService } from './servicios/mobile-auth.service';
import { MobileGoogleAccountsController } from './controladores/mobile-google-accounts.controller';
import { MobileGoogleAccountsService } from './servicios/mobile-google-accounts.service';

@Module({
  controllers: [MobileAuthController, MobileGoogleAccountsController, AccountDeviceLinksController],
  providers: [MobileAuthService, MobileGoogleAccountsService, AccountDeviceLinkService],
  exports: [AccountDeviceLinkService],
})
export class MobileAuthModule {}
