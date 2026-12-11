import { Module } from '@nestjs/common';

import { MobileAuthController } from './mobile-auth.controller';
import { MobileAuthService } from './mobile-auth.service';
import { MobileGoogleAccountsController } from './mobile-google-accounts.controller';
import { MobileGoogleAccountsService } from './mobile-google-accounts.service';

@Module({
  controllers: [MobileAuthController, MobileGoogleAccountsController],
  providers: [MobileAuthService, MobileGoogleAccountsService],
})
export class MobileAuthModule {}
