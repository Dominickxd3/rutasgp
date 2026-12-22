import { useEffect, useState } from 'react';

import type { PlacePin } from '../tipos/locations-map.types';
import { resetPin, undoPin } from '../utilidades/place-pin';
import './nueva-geocerca.scss';

/** Zoom en el que ya se distingue el establecimiento. */
export const PLACE_ZOOM = 18;

interface Props {
  place: PlacePin;
  delimited: boolean;
  /** El marcador está a la vista y se puede arrastrar. */
  movable: boolean;
  onCenter: (zoom: number) => void;
  /** Marcador devuelto a una posición anterior. */
  onRestore: (place: PlacePin) => void;
}

/** Barra sobre el mapa con el lugar buscado y si su geocerca ya está dibujada. */
export function PlaceBar({ place, delimited, movable, onCenter, onRestore }: Props) {
  const [adjusting, setAdjusting] = useState(false);
  // Al soltar el marcador (o al buscar otro lugar) termina el ajuste
  useEffect(() => setAdjusting(false), [place.latitude, place.longitude]);

  return (
    <section className="place-bar" aria-label="Ubicación buscada">
      <div className="place-bar__info">
        <span className="place-bar__icon"><i className="pi pi-map-marker" aria-hidden="true" /></span>
        <div>
          <strong title={place.name}>{place.name}</strong>
          <small title={place.address}>{place.address || 'Sin dirección en Google'}</small>
          <em className={delimited ? 'is-done' : undefined}>{delimited ? 'Geocerca delimitada' : 'Geocerca sin delimitar'}</em>
        </div>
      </div>
      <div className="place-bar__actions">
        <button type="button" onClick={() => onCenter(PLACE_ZOOM)}>
          <i className="pi pi-bullseye" aria-hidden="true" /> Centrar ubicación
        </button>
        {movable && (
          <button type="button" aria-pressed={adjusting}
            onClick={() => { setAdjusting(true); onCenter(PLACE_ZOOM + 1); }}>
            <i className="pi pi-arrows-alt" aria-hidden="true" /> Ajustar marcador
          </button>
        )}
      </div>
      {movable && place.previous.length > 0 && (
        <div className="place-bar__moved" role="status">
          <span>Moviste el marcador.</span>
          <button type="button" onClick={() => onRestore(undoPin(place))}>
            <i className="pi pi-undo" aria-hidden="true" /> Deshacer
          </button>
          {place.previous.length > 1 && (
            <button type="button" onClick={() => onRestore(resetPin(place))}>Volver al punto de Google</button>
          )}
        </div>
      )}
      {adjusting && movable && <p role="status">Arrastra el marcador rojo hasta el punto correcto.</p>}
    </section>
  );
}
