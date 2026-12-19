export type MapProviderId = 'osm' | 'google' | 'google-satellite';

export interface MapProvider {
  id: MapProviderId;
  available: boolean;
  reason: string | null;
}
