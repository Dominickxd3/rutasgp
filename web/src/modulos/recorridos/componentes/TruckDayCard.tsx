import type { HistoryStop } from '../../historial/tipos/history.types';
import type { TripRecord } from '../tipos/trip.types';
import { formatDuration, formatTime } from '../utilidades/trips-format.utils';
import { tripsCountLabel, truckDayMetrics, truckSubtitle, type TruckDay } from '../utilidades/truck-day.utils';
import { TripDayTabs } from './TripDayTabs';

interface Props {
  day: TruckDay;
  /** «hoy» o «el 19/12»: para «3 recorridos registrados hoy». */
  dayLabel: string;
  expanded: boolean;
  onToggle: () => void;
  selectedTripId: number | null;
  loadingTripId: number | null;
  roadsTripId?: number | null;
  selectedStops: HistoryStop[] | null;
  onSelectTrip: (trip: TripRecord) => void;
}

const PLACE_LABEL = { FUERA: 'Fuera de planta', PLANTA: 'En planta' } as const;

/** Ficha por camión: resumen en una línea y, al abrirla, sus métricas y el detalle en pestañas. */
export function TruckDayCard({
  day, dayLabel, expanded, onToggle, selectedTripId, loadingTripId, roadsTripId = null, selectedStops, onSelectTrip,
}: Props) {
  const placeClass = `truck-day__place truck-day__place--${day.place === 'FUERA' ? 'outside' : 'plant'}`;
  const panelId = `truck-day-${day.plate}`;
  const metrics = truckDayMetrics(day, Date.now());
  const registered = `${tripsCountLabel(day.trips.length)} ${day.trips.length === 1 ? 'registrado' : 'registrados'} ${dayLabel}`;

  return (
    <article className={`truck-day ${expanded ? 'is-expanded' : ''}`}>
      <button type="button" className="truck-day__summary" onClick={onToggle} aria-expanded={expanded} aria-controls={panelId}>
        <span className="truck-day__icon"><i className="pi pi-truck" aria-hidden="true" /></span>
        <span className="truck-day__title">
          <strong>{day.plate}</strong>
          <span>{expanded ? registered : truckSubtitle(day, formatTime)}</span>
        </span>
        <span className={placeClass}>{PLACE_LABEL[day.place]}</span>
        <i className={`pi ${expanded ? 'pi-chevron-up' : 'pi-chevron-right'} truck-day__chevron`} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="truck-day__body" id={panelId}>
          {day.trips.length > 0 ? (
            <>
              <dl className="truck-metrics">
                <div><dt>Distancia total</dt><dd>{metrics.km.toFixed(1)} km</dd></div>
                <div><dt>Tiempo fuera de planta</dt><dd>{formatDuration(metrics.outsideSeconds)}</dd></div>
                <div><dt>Paradas detectadas</dt><dd>{metrics.stops}</dd></div>
                <div>
                  <dt>Cobertura GPS</dt>
                  <dd className={metrics.coveragePct !== null && metrics.coveragePct < 95 ? 'is-low' : undefined}>
                    {metrics.coveragePct === null ? '—' : `${Math.round(metrics.coveragePct)}%`}
                  </dd>
                </div>
              </dl>
              <TripDayTabs day={day} selectedTripId={selectedTripId} loadingTripId={loadingTripId}
                roadsTripId={roadsTripId} selectedStops={selectedStops} onSelectTrip={onSelectTrip} />
            </>
          ) : (
            <p className="truck-day__empty">
              {day.place === 'FUERA' ? 'Ya estaba fuera de planta al empezar el día.' : `No salió de planta ${dayLabel}.`}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
