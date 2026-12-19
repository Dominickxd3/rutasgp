import { Module } from '@nestjs/common';

import { HistoryController } from './controladores/history.controller';
import { HistoryService } from './servicios/history.service';
import { RoadMatchingModule } from '../ajusteVial/road-matching.module';
import { PhoneCoverageService } from './servicios/phone-coverage.service';
import { HistoryAuditService } from './servicios/history-audit.service';

@Module({
  imports: [RoadMatchingModule],
  controllers: [HistoryController],
  providers: [HistoryService, PhoneCoverageService, HistoryAuditService],
})
export class HistoryModule {}
