import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';

import { mapConfig } from '../../../configuracion/map';
import type { AccessLocation } from '../servicios/access.service';
import { accuracyRing } from '../utilidades/access-location';

/** Respaldo sin Google: el mismo punto y margen sobre el mapa básico. */
export function AccessBasicMap({ location, label }: { location: AccessLocation; label: string }) {
  const container = useRef<HTMLDivElement>(null);
  const { latitude, longitude, accuracyM } = location;
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current, style: mapConfig.styleUrl, center: [longitude, latitude], zoom: 15,
      attributionControl: { compact: true }, maplibreLogo: false, cooperativeGestures: true,
      locale: { 'CooperativeGesturesHandler.WindowsHelpText': 'Usa Ctrl + rueda para acercar', 'CooperativeGesturesHandler.MobileHelpText': 'Usa dos dedos para mover el mapa' },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    new maplibregl.Marker({ color: '#dc2626' }).setLngLat([longitude, latitude]).addTo(map);
    if (accuracyM) {
      const ring = accuracyRing(latitude, longitude, accuracyM);
      const bounds = new maplibregl.LngLatBounds();
      ring.forEach((point) => bounds.extend(point));
      map.fitBounds(bounds, { padding: 24, maxZoom: 16, animate: false });
      map.on('load', () => {
        map.addSource('margen', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } } });
        map.addLayer({ id: 'margen', type: 'fill', source: 'margen', paint: { 'fill-color': '#dc2626', 'fill-opacity': 0.12, 'fill-outline-color': '#dc2626' } });
      });
    }
    return () => map.remove();
  }, [latitude, longitude, accuracyM]);
  return <div ref={container} className="accesos__map" role="region" aria-label={label} />;
}
