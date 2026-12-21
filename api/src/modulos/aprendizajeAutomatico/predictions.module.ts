import { Module } from '@nestjs/common';

import { PredictionsController } from './controladores/predictions.controller';
import { PredictionService } from './servicios/prediction.service';

@Module({
  controllers: [PredictionsController],
  providers: [PredictionService],
  exports: [PredictionService],
})
export class PredictionsModule {}
