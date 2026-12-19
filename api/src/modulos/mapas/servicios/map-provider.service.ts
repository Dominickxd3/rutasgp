import { Injectable } from '@nestjs/common';

import type { MapProvider } from '../tipos/map-provider.types';
import { GoogleTilesService } from './google-tiles.service';
import { MapUsageService } from './map-usage.service';

/** Decide qué mapas se pueden elegir. OpenStreetMap siempre está disponible. */
@Injectable()
export class MapProviderService {
  constructor(
    private readonly google: GoogleTilesService,
    private readonly usage: MapUsageService,
  ) {}

  list(): MapProvider[] {
    const reason = this.googleBlockedReason();
    const available = reason === null;
    return [
      { id: 'osm', available: true, reason: null },
      { id: 'google', available, reason },
      { id: 'google-satellite', available, reason },
    ];
  }

  private googleBlockedReason(): string | null {
    if (!this.google.configured) return 'Falta activar Google Maps en el servidor.';
    if (this.usage.exhausted) return 'Se alcanzó el límite de consumo de Google Maps.';
    if (!this.google.healthy) return 'Google Maps no está disponible por el momento.';
    return null;
  }
}
