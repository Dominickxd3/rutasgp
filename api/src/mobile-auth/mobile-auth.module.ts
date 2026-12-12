import { Module } from '@nestjs/common';

import { AccountDeviceLinkService } from './account-device-link.service';
import { AccountDeviceLinksController } from './account-device-links.controller';
import { MobileAuthController } from './mobile-auth.controller';
import { MobileAuthService } from './mobile-auth.service';
import { MobileGoogleAccountsController } from './mobile-google-accounts.controller';
import { MobileGoogleAccountsService } from './mobile-google-accounts.service';

@Module({
  controllers: [MobileAuthController, MobileGoogleAccountsController, AccountDeviceLinksController],
  providers: [MobileAuthService, MobileGoogleAccountsService, AccountDeviceLinkService],
  exports: [AccountDeviceLinkService],
})
export class MobileAuthModule {}
