import { loadMapsLibraries } from '../../../compartido/mapas/google-loader';
import type { AccessLocation } from '../servicios/access.service';

interface AuditMap {
  element: HTMLDivElement;
  show: (location: AccessLocation) => void;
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
  return {
    element,
    show({ latitude, longitude, accuracyM }) {
      const center = { lat: latitude, lng: longitude };
      marker.setPosition(center);
      margin.setVisible(Boolean(accuracyM));
      map.setCenter(center);
      map.setZoom(16);
      if (!accuracyM) return;
      margin.setCenter(center);
      margin.setRadius(accuracyM);
      // Con un margen pequeño, ajustar al círculo acercaría demasiado
      const bounds = margin.getBounds();
      if (bounds && accuracyM > 200) map.fitBounds(bounds, 16);
    },
  };
}
