import type { LatLng } from '../../../utilidades/geo';
import type { PlacePin } from '../tipos/locations-map.types';

/** Mueve el marcador y recuerda de dónde salió, para poder deshacerlo. */
export function movePin(pin: PlacePin, { latitude, longitude }: LatLng): PlacePin {
  return { ...pin, latitude, longitude, previous: [...pin.previous, { latitude: pin.latitude, longitude: pin.longitude }] };
}

/** Deshace el último movimiento. */
export function undoPin(pin: PlacePin): PlacePin {
  const last = pin.previous.at(-1);
  return last ? { ...pin, ...last, previous: pin.previous.slice(0, -1) } : pin;
}

/** Vuelve al punto que dio Google, sin importar cuántas veces se movió. */
export function resetPin(pin: PlacePin): PlacePin {
  const [first] = pin.previous;
  return first ? { ...pin, ...first, previous: [] } : pin;
}
