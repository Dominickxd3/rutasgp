import { useState } from 'react';

import type { TripRecord } from '../tipos/trip.types';
import { formatDuration, formatTime } from '../utilidades/trips-format.utils';
import { tripStatusLabel } from '../utilidades/trip-status.utils';
import { tripDurationSeconds } from '../utilidades/truck-day.utils';

interface Props {
  trip: TripRecord;
  number: number;
  selected: boolean;
  loading: boolean;
  /** Ya dibujado con el trazado rápido; falta el ajuste a calles. */
  adjusting?: boolean;
  /** Abierto al inicio (único recorrido del día o el que está en el mapa). */
  defaultOpen: boolean;
  onSelect: () => void;
}

export function tripNumber(number: number): string {
  return `Recorrido ${String(number).padStart(2, '0')}`;
}

/** Estado corto del recorrido para su etiqueta. */
export function tripChip(trip: TripRecord): { label: string; tone: string } {
  if (trip.estado === 'EN_CURSO') return { label: 'En curso', tone: 'is-active' };
  if (trip.cantidadGaps > 0 || trip.estado === 'PARCIAL') return { label: 'Con cortes GPS', tone: 'is-warn' };
  if (trip.estado === 'INCOMPLETO') return { label: tripStatusLabel(trip.estado), tone: 'is-warn' };
  return { label: 'Completado', tone: '' };
}

/** Un recorrido del día: salida, distribución y retorno en una línea de tiempo vertical. */
export function TripActivityItem({ trip, number, selected, loading, adjusting = false, defaultOpen, onSelect }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const km = ((trip.distanciaObservadaM ?? 0) / 1000).toFixed(1);
  const active = trip.estado === 'EN_CURSO';
  const chip = tripChip(trip);
  const stops = `${trip.cantidadParadas} ${trip.cantidadParadas === 1 ? 'parada' : 'paradas'}`;
  const panelId = `trip-${trip.idRecorrido}`;

  return (
    <li className={`trip-item ${selected ? 'is-selected' : ''}`}>
      <button type="button" className="trip-item__head" onClick={() => setOpen((value) => !value)}
        aria-expanded={open || selected} aria-controls={panelId}>
        <strong>{tripNumber(number)}</strong>
        <span className={`trip-item__chip ${chip.tone}`}>{chip.label}</span>
        <i className={`pi ${open || selected ? 'pi-chevron-up' : 'pi-chevron-down'}`} aria-hidden="true" />
      </button>

      {(open || selected) && (
        <div id={panelId}>
          <ol className="trip-timeline">
            <li className="trip-timeline__step trip-timeline__step--out">
              <i className="pi pi-sign-out" aria-hidden="true" />
              <div>
                <span className="trip-timeline__row"><strong>Salida de planta</strong><time>{formatTime(trip.fechaInicioUtc)}</time></span>
                <small>{trip.sedeNombre ?? 'Planta'}</small>
              </div>
            </li>
            <li className="trip-timeline__step trip-timeline__step--route">
              <i className="pi pi-truck" aria-hidden="true" />
              <div>
                <span className="trip-timeline__row">
                  <strong>{active ? 'En distribución' : 'Recorrido en distribución'}</strong>
                  <time>{formatDuration(tripDurationSeconds(trip, Date.now()))}</time>
                </span>
                <small>{km} km · {stops}</small>
              </div>
            </li>
            <li className={`trip-timeline__step trip-timeline__step--in ${active ? 'is-pending' : ''}`}>
              <i className="pi pi-sign-in" aria-hidden="true" />
              <div>
                <span className="trip-timeline__row">
                  <strong>Retorno a planta</strong>
                  <time>{trip.fechaFinUtc ? formatTime(trip.fechaFinUtc) : '—'}</time>
                </span>
                <small>{active ? 'Aún en ruta' : trip.fechaFinUtc ? 'Recorrido finalizado' : 'No se registró el retorno'}</small>
              </div>
            </li>
          </ol>
          <button type="button" className={`trip-item__map ${selected ? 'is-on' : ''}`} onClick={onSelect} aria-pressed={selected}>
            {loading
              ? <><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Cargando en el mapa…</>
              : adjusting
                ? <span role="status"><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Ajustando a calles…</span>
                : selected
                  ? <><i className="pi pi-eye-slash" aria-hidden="true" /> Quitar del mapa</>
                  : <><i className="pi pi-map" aria-hidden="true" /> Ver en el mapa</>}
          </button>
        </div>
      )}
    </li>
  );
}
