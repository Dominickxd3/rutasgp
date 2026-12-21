import type { GeofenceMapLabel } from '../../geocercas/utilidades/geofence-labels';

/** Por debajo de este zoom los marcadores se achican para no tapar el mapa. */
export const GEOFENCE_NAMES_ZOOM = 15;

/**
 * Marcador de una geocerca (pin del color de su categoría, con edificio o persona).
 * El nombre se ve en el seleccionado (o en todos con la capa «Nombres»). Las sedes
 * llevan un contador con los camiones dentro. Al tocarlo se abre su ficha.
 */
export function createGeofenceLabel(onSelect?: (id: string) => void): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'geofence-pin';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'geofence-pin__marker';
  const icon = document.createElement('i');
  icon.setAttribute('aria-hidden', 'true');
  const badge = document.createElement('span');
  badge.className = 'geofence-pin__count';
  button.append(icon);
  const name = document.createElement('span');
  name.className = 'geofence-pin__name';
  const title = document.createElement('strong');
  const detail = document.createElement('small');
  name.append(title, detail);
  element.append(name, button, badge);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const id = element.dataset.id;
    if (id) onSelect?.(id);
  });
  return element;
}

export function updateGeofenceLabel(element: HTMLElement, label: GeofenceMapLabel, zoom: number): void {
  element.dataset.id = label.id;
  element.style.setProperty('--geofence-color', label.color);
  element.classList.toggle('is-selected', label.selected);
  element.classList.toggle('is-far', zoom < GEOFENCE_NAMES_ZOOM);
  element.classList.toggle('is-sede', label.category === 'sede');
  element.classList.toggle('is-named', label.named);
  const badge = element.querySelector<HTMLElement>('.geofence-pin__count');
  if (badge) {
    const text = label.count === null ? '' : String(label.count);
    if (badge.textContent !== text) badge.textContent = text;
    badge.hidden = label.count === null;
  }
  const button = element.querySelector<HTMLButtonElement>('.geofence-pin__marker');
  if (button) {
    button.title = `${label.name} · ${label.detail}`;
    button.setAttribute('aria-label', `${label.name} (${label.detail})`);
    button.setAttribute('aria-pressed', String(label.selected));
  }
  const icon = element.querySelector('i');
  if (icon && icon.className !== label.icon) icon.className = label.icon;
  const title = element.querySelector('.geofence-pin__name strong');
  if (title && title.textContent !== label.name) title.textContent = label.name;
  const detail = element.querySelector('.geofence-pin__name small');
  if (detail && detail.textContent !== label.detail) detail.textContent = label.detail;
}
