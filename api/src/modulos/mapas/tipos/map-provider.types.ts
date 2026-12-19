export type MapProviderId = 'osm' | 'google' | 'google-satellite';

/** Tipo de mapa tal como lo nombra la Map Tiles API de Google. */
export type GoogleMapType = 'roadmap' | 'satellite';

export interface MapProvider {
  id: MapProviderId;
  available: boolean;
  /** Por qué no se puede elegir; null si está disponible. */
  reason: string | null;
}

export interface MapUsage {
  day: string;
  dayTiles: number;
  month: string;
  monthTiles: number;
}

export interface MapTile {
  body: Buffer;
  contentType: string;
  cacheControl: string;
}
