import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { PredictionService } from '../servicios/prediction.service';

@ApiTags('predictions')
@ApiSecurity('api-key')
@Controller('predictions')
export class PredictionsController {
  constructor(private readonly predictions: PredictionService) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Indica si hay un modelo de predicción activado y disponible' })
  status() {
    return this.predictions.status();
  }
}
