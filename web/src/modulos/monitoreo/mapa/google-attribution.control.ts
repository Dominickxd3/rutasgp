import type { IControl } from 'maplibre-gl';

/** Muestra «Google Maps» y los derechos de la zona visible, como exige Google. */
export class GoogleAttributionControl implements IControl {
  private readonly element = document.createElement('div');

  constructor() {
    this.element.className = 'maplibregl-ctrl map-google-attribution';
    this.show(null);
  }

  onAdd(): HTMLElement {
    return this.element;
  }

  onRemove(): void {
    this.element.remove();
  }

  /** null oculta el texto (cuando el mapa no es de Google). */
  show(copyright: string | null): void {
    this.element.hidden = copyright === null;
    this.element.textContent = copyright ? `Google Maps · ${copyright}` : 'Google Maps';
  }
}
