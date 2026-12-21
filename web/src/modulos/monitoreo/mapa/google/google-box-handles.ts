import type { LatLng } from '../../../../utilidades/geo';
import { keepRectangle } from '../../../geocercas/utilidades/shape-mode';

const toLiteral = (point: LatLng): google.maps.LatLngLiteral => ({ lat: point.latitude, lng: point.longitude });

/**
 * Puntos para editar una caja: esquinas y lados. A diferencia de los de Google, la figura
 * se corrige durante el arrastre y nunca deja de ser un rectángulo.
 */
export class BoxHandles {
  private corners: google.maps.Marker[] = [];
  private sides: google.maps.Marker[] = [];
  private polygon: google.maps.Polygon | null = null;
  private color = '';
  private start: LatLng[] | null = null;

  constructor(
    private readonly map: google.maps.Map,
    private readonly onPreview: (polygon: google.maps.Polygon, vertices: LatLng[]) => void,
    private readonly onEnd: () => void,
  ) {}

  show(polygon: google.maps.Polygon, color: string): void {
    if (this.start) return;
    if (this.polygon !== polygon || this.color !== color) {
      this.hide();
      this.polygon = polygon;
      this.color = color;
      this.sides = [0, 1, 2, 3].map((index) => this.createHandle(index, true));
      this.corners = [0, 1, 2, 3].map((index) => this.createHandle(index, false));
    }
    this.reposition();
  }

  hide(): void {
    [...this.corners, ...this.sides].forEach((marker) => marker.setMap(null));
    this.corners = [];
    this.sides = [];
    this.polygon = null;
    this.start = null;
  }

  /** Lleva los puntos a donde está la caja (también mientras se arrastra entera). */
  reposition(except?: google.maps.Marker): void {
    const vertices = this.vertices();
    if (vertices.length !== 4) return;
    vertices.forEach((vertex, i) => {
      const next = vertices[(i + 1) % 4];
      if (this.corners[i] !== except) this.corners[i]?.setPosition(toLiteral(vertex));
      if (this.sides[i] !== except) {
        this.sides[i]?.setPosition({ lat: (vertex.latitude + next.latitude) / 2, lng: (vertex.longitude + next.longitude) / 2 });
      }
    });
  }

  private vertices(): LatLng[] {
    return this.polygon?.getPath().getArray().map((point) => ({ latitude: point.lat(), longitude: point.lng() })) ?? [];
  }

  private createHandle(index: number, side: boolean): google.maps.Marker {
    const marker = new google.maps.Marker({
      map: this.map, draggable: true, crossOnDrag: false, cursor: 'grab', zIndex: side ? 41 : 42,
      title: side ? 'Arrastra para agrandar o achicar este lado' : 'Arrastra para cambiar el tamaño',
      icon: {
        path: google.maps.SymbolPath.CIRCLE, scale: side ? 5.5 : 8, fillOpacity: 1,
        fillColor: side ? this.color : '#ffffff', strokeColor: side ? '#ffffff' : this.color, strokeWeight: side ? 2 : 3.5,
      },
    });
    marker.addListener('dragstart', () => { this.start = this.vertices(); });
    marker.addListener('drag', () => {
      const position = marker.getPosition();
      if (!this.start || !this.polygon || !position) return;
      const point = { latitude: position.lat(), longitude: position.lng() };
      const next = side
        ? [...this.start.slice(0, index + 1), point, ...this.start.slice(index + 1)]
        : this.start.map((vertex, i) => (i === index ? point : vertex));
      this.onPreview(this.polygon, keepRectangle(this.start, next));
      this.reposition(marker);
    });
    marker.addListener('dragend', () => {
      this.start = null;
      this.reposition();
      this.onEnd();
    });
    return marker;
  }
}
