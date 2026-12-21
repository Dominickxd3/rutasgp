import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { ModelStatus, TripDurationPrediction, TripDurationRequest } from '../tipos/prediction.types';

/**
 * Único punto de contacto con el servicio de aprendizaje automático (FastAPI).
 * Apagado por defecto: sin un modelo validado no se entrega ninguna predicción.
 */
@Injectable()
export class PredictionService {
  constructor(private readonly config: ConfigService) {}

  async status(): Promise<ModelStatus> {
    if (!this.enabled) return { activado: false, disponible: false, version: null };
    try {
      const model = await this.call<{ disponible: boolean; version: string | null }>('/modelos/duracion-recorrido');
      return { activado: true, disponible: model.disponible, version: model.version };
    } catch {
      return { activado: true, disponible: false, version: null };
    }
  }

  async tripDuration(request: TripDurationRequest): Promise<TripDurationPrediction> {
    if (!this.enabled) throw new ServiceUnavailableException('Las predicciones no están activadas.');
    return this.call<TripDurationPrediction>('/predicciones/duracion-recorrido', request);
  }

  private get enabled(): boolean {
    return this.config.get<boolean>('ml.enabled', false);
  }

  private async call<T>(path: string, body?: object): Promise<T> {
    const response = await fetch(`${this.config.get<string>('ml.baseUrl')}${path}`, {
      signal: AbortSignal.timeout(this.config.get<number>('ml.timeoutMs', 2_000)),
      ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
    }).catch(() => null);
    if (!response?.ok) throw new ServiceUnavailableException('No hay una predicción disponible.');
    return (await response.json()) as T;
  }
}
