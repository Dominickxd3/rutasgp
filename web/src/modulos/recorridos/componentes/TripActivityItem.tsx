import type { HistoryStop } from '../../historial/tipos/history.types';
import type { TripRecord } from '../tipos/trip.types';
import { formatDuration, formatTime } from '../utilidades/trips-format.utils';
import { formatClockOffset, noSignalKilometers, tripStatusLabel } from '../utilidades/trip-status.utils';
import { formatCoordinates, formatDate, tripDurationSeconds } from '../utilidades/truck-day.utils';

interface Props {
  trip: TripRecord;
  number: number;
  selected: boolean;
  loading: boolean;
  /** Ya dibujado con el trazado rápido; falta el ajuste a calles. */
  adjusting?: boolean;
  /** Paradas del recorrido seleccionado; null mientras se cargan o si no está seleccionado. */
  stops: HistoryStop[] | null;
  onSelect: () => void;
}

const PLACE: Record<NonNullable<HistoryStop['locationType']>, string> = {
  SEDE: 'En sede',
  CLIENTE: 'Cliente',
  OTRA: 'Otro lugar',
  DESCONOCIDA: 'Lugar sin identificar',
};

function statusTone(trip: TripRecord): string {
  if (trip.estado === 'EN_CURSO') return 'trip-activity__status--active';
  if (trip.estado === 'INCOMPLETO' || trip.estado === 'PARCIAL') return 'trip-activity__status--warn';
  return '';
}

function MapLink({ latitude, longitude }: { latitude: number | null | undefined; longitude: number | null | undefined }) {
  const text = formatCoordinates(latitude, longitude);
  if (!text) return <span className="trip-activity__muted">Sin coordenadas</span>;
  return (
    <a href={`https://www.google.com/maps?q=${latitude},${longitude}`} target="_blank" rel="noopener noreferrer"
      title="Abrir en Google Maps" onClick={(event) => event.stopPropagation()}>
      {text}
    </a>
  );
}

/** Un recorrido dentro de la tarjeta del camión. Al seleccionarlo muestra sus cinco eventos. */
export function TripActivityItem({ trip, number, selected, loading, adjusting = false, stops, onSelect }: Props) {
  const km = ((trip.distanciaObservadaM ?? 0) / 1000).toFixed(1);
  const gps = trip.coberturaGpsPct ?? 100;
  const active = trip.estado === 'EN_CURSO';
  const duration = formatDuration(tripDurationSeconds(trip, Date.now()));
  const noSignalKm = noSignalKilometers(trip);

  return (
    <li className={`trip-activity ${selected ? 'is-selected' : ''}`}>
      <button type="button" className="trip-activity__main" onClick={onSelect} aria-pressed={selected}
        title={selected ? 'Quitar del mapa' : 'Ver este recorrido en el mapa'}>
        <span className="trip-activity__head">
          <strong>Recorrido {number}</strong>
          <span className={`trip-activity__status ${statusTone(trip)}`}>{tripStatusLabel(trip.estado)}</span>
        </span>
        <span className="trip-activity__row">
          <span><i className="pi pi-sign-out" aria-hidden="true" /> Salida de planta</span>
          <strong>{formatTime(trip.fechaInicioUtc)}</strong>
        </span>
        <span className="trip-activity__row">
          {active
            ? <><span><i className="pi pi-send" aria-hidden="true" /> Estado</span><strong>En curso</strong></>
            : <><span><i className="pi pi-sign-in" aria-hidden="true" /> Retorno a planta</span>
              <strong>{trip.fechaFinUtc ? formatTime(trip.fechaFinUtc) : 'Sin retorno'}</strong></>}
        </span>
        <span className="trip-activity__metrics">
          <span>{km} km</span>
          <span>{trip.cantidadParadas} {trip.cantidadParadas === 1 ? 'parada' : 'paradas'}</span>
          <span className={gps >= 95 ? 'trip-activity__gps--ok' : 'trip-activity__gps--low'}>GPS {Number(gps.toFixed(1))} %</span>
        </span>
        <span className="trip-activity__select">
          {loading
            ? <><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Cargando en el mapa…</>
            : adjusting
              ? <span role="status"><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Ajustando a calles…</span>
            : selected
              ? <><i className="pi pi-map" aria-hidden="true" /> Recorrido seleccionado <i className="pi pi-check-circle" aria-hidden="true" /></>
              : <><i className="pi pi-map" aria-hidden="true" /> Ver en mapa</>}
        </span>
      </button>

      {selected && (
        <dl className="trip-events">
          <div className="trip-events__item">
            <dt><i className="pi pi-sign-out" aria-hidden="true" /> Salida de geocerca</dt>
            <dd>
              {formatDate(trip.fechaInicioUtc)} · {formatTime(trip.fechaInicioUtc)}
              <br /><MapLink latitude={trip.salidaLatitud} longitude={trip.salidaLongitud} />
            </dd>
          </div>
          {active && (
            <div className="trip-events__item">
              <dt><i className="pi pi-send" aria-hidden="true" /> Recorrido activo</dt>
              <dd>{km} km · {duration} · {trip.cantidadPuntos} posiciones GPS</dd>
            </div>
          )}
          <div className="trip-events__item">
            <dt><i className="pi pi-map-marker" aria-hidden="true" /> Paradas</dt>
            <dd>
              {stops === null
                ? <span className="trip-activity__muted">{trip.cantidadParadas} · {formatDuration(trip.duracionParadasSeg)} en total</span>
                : stops.length === 0
                  ? <span className="trip-activity__muted">Sin paradas</span>
                  : (
                    <ol className="trip-events__stops">
                      {stops.map((stop) => (
                        <li key={stop.start}>
                          <span>{formatTime(stop.start)} · {formatDuration(stop.seconds)}</span>
                          <span>{PLACE[stop.locationType ?? 'DESCONOCIDA']}</span>
                          <MapLink latitude={stop.latitude} longitude={stop.longitude} />
                        </li>
                      ))}
                    </ol>
                  )}
            </dd>
          </div>
          {!active && (
            <>
              <div className="trip-events__item">
                <dt><i className="pi pi-sign-in" aria-hidden="true" /> Entrada a geocerca</dt>
                <dd>{trip.fechaFinUtc ? `${formatDate(trip.fechaFinUtc)} · ${formatTime(trip.fechaFinUtc)}` : 'No se registró el retorno'}</dd>
              </div>
              <div className="trip-events__item">
                <dt><i className="pi pi-flag" aria-hidden="true" /> Cierre del recorrido</dt>
                <dd>{km} km · {duration} · {trip.cantidadPuntos} posiciones GPS</dd>
              </div>
            </>
          )}
          {trip.desfaseRelojMin && (
            <p className="trip-events__note">
              <i className="pi pi-info-circle" aria-hidden="true" /> Hora corregida: el GPS de este camión marca {formatClockOffset(trip.desfaseRelojMin)} de más.
            </p>
          )}
          {noSignalKm && (
            <p className="trip-events__note">
              <i className="pi pi-info-circle" aria-hidden="true" /> {noSignalKm} de los {km} km están sin GPS del camión y se suman en línea recta.
            </p>
          )}
        </dl>
      )}
    </li>
  );
}
