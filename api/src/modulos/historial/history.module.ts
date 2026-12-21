import { Module } from '@nestjs/common';

import { HistoryController } from './controladores/history.controller';
import { HistoryService } from './servicios/history.service';
import { RoadMatchingModule } from '../ajusteVial/road-matching.module';
import { TripsModule } from '../recorridos/trips.module';
import { PhoneCoverageService } from './servicios/phone-coverage.service';
import { HistoryAuditService } from './servicios/history-audit.service';
import { HistoryPrewarmService } from './servicios/history-prewarm.service';

@Module({
  imports: [RoadMatchingModule, TripsModule],
  controllers: [HistoryController],
  providers: [HistoryService, PhoneCoverageService, HistoryAuditService, HistoryPrewarmService],
})
export class HistoryModule {}
