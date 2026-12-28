import { contar } from '../../../compartido/mapas/consumo';
import { loadMapsLibraries } from '../../../compartido/mapas/google-loader';
import type { Geofence } from '../../geocercas/tipos/geofence.types';
import type { AccessLocation } from '../servicios/access.service';

interface AuditMap {
  element: HTMLDivElement;
  show: (location: AccessLocation, area?: Geofence | null) => void;
}

let instance: Promise<AuditMap> | null = null;

/** Un solo mapa de Google para todos los eventos: cada mapa nuevo cuenta como una carga facturable. */
export function getAuditMap(): Promise<AuditMap> {
  instance ??= create().catch((error: unknown) => {
    instance = null; // permite reintentar en el siguiente evento
    throw error;
  });
  return instance;
}

async function create(): Promise<AuditMap> {
  const { maps } = await loadMapsLibraries();
  const element = document.createElement('div');
  element.style.cssText = 'width:100%;height:100%';
  contar('MAPA');
  const map = new maps.Map(element, {
    center: { lat: -12.0464, lng: -77.0428 }, zoom: 16, mapTypeId: 'roadmap', tilt: 0,
    mapTypeControl: false, streetViewControl: false, fullscreenControl: false, rotateControl: false, cameraControl: false,
    zoomControl: true, clickableIcons: false,
    // La ventana se desplaza con la rueda: el mapa solo se acerca con Ctrl o dos dedos
    gestureHandling: 'cooperative',
  });
  const marker = new google.maps.Marker({ map });
  const margin = new maps.Circle({
    map, clickable: false, strokeColor: '#dc2626', strokeOpacity: 0.6, strokeWeight: 1, fillColor: '#dc2626', fillOpacity: 0.12,
  });
  const areaStyle = { map, clickable: false, visible: false, strokeColor: '#16803c', strokeOpacity: 0.9, strokeWeight: 2, fillColor: '#16803c', fillOpacity: 0.12 };
  const circle = new maps.Circle(areaStyle);
  const polygon = new maps.Polygon(areaStyle);
  return {
    element,
    show({ latitude, longitude, accuracyM }, area = null) {
      const center = { lat: latitude, lng: longitude };
      marker.setPosition(center);
      margin.setVisible(Boolean(accuracyM));
      map.setCenter(center);
      map.setZoom(16);
      circle.setVisible(area?.shape === 'circle');
      polygon.setVisible(area?.shape === 'polygon');
      if (area) {
        const all = new google.maps.LatLngBounds(center);
        if (area.shape === 'circle') {
          circle.setCenter({ lat: area.latitude, lng: area.longitude });
          circle.setRadius(area.radius);
          all.union(circle.getBounds()!);
        } else {
          const path = area.vertices.map((vertex) => ({ lat: vertex.latitude, lng: vertex.longitude }));
          polygon.setPath(path);
          path.forEach((vertex) => all.extend(vertex));
        }
        map.fitBounds(all, 24);
      }
      if (!accuracyM) return;
      margin.setCenter(center);
      margin.setRadius(accuracyM);
      // Con un margen pequeño, ajustar al círculo acercaría demasiado
      const bounds = margin.getBounds();
      if (bounds && accuracyM > 200 && !area) map.fitBounds(bounds, 16);
    },
  };
}
