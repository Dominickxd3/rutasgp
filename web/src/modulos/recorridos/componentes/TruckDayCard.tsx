import { useState } from 'react';

import type { HistoryStop } from '../../historial/tipos/history.types';
import type { TripRecord } from '../tipos/trip.types';
import { formatTime } from '../utilidades/trips-format.utils';
import { tripsCountLabel, truckSubtitle, type TruckDay } from '../utilidades/truck-day.utils';
import { PlantCycleSteps } from './PlantCycleSteps';
import { TripActivityItem } from './TripActivityItem';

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

/** Una tarjeta por camión: resumen en una línea y, al abrirla, su ciclo y sus recorridos del día. */
export function TruckDayCard({
  day, dayLabel, expanded, onToggle, selectedTripId, loadingTripId, roadsTripId = null, selectedStops, onSelectTrip,
}: Props) {
  const [activityOpen, setActivityOpen] = useState(true);
  const placeClass = `truck-day__place truck-day__place--${day.place === 'FUERA' ? 'outside' : 'plant'}`;
  const panelId = `truck-day-${day.plate}`;

  return (
    <article className={`truck-day ${expanded ? 'is-expanded' : ''}`}>
      <button type="button" className="truck-day__summary" onClick={onToggle} aria-expanded={expanded} aria-controls={panelId}>
        <span className="truck-day__icon"><i className="pi pi-truck" aria-hidden="true" /></span>
        <span className="truck-day__title">
          <strong>{day.plate}</strong>
          <span>{expanded ? `${tripsCountLabel(day.trips.length)} ${day.trips.length === 1 ? 'registrado' : 'registrados'} ${dayLabel}` : truckSubtitle(day, formatTime)}</span>
        </span>
        <span className={placeClass}>{PLACE_LABEL[day.place]}</span>
        <i className={`pi ${expanded ? 'pi-angle-up' : 'pi-angle-right'} truck-day__chevron`} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="truck-day__body" id={panelId}>
          <dl className="truck-day__stats">
            <div><dt>Distancia total</dt><dd>{day.totalKm.toFixed(1)} km</dd></div>
            <div><dt>Paradas</dt><dd>{day.totalStops}</dd></div>
            <div><dt>Última salida</dt><dd>{formatTime(day.lastDeparture)}</dd></div>
          </dl>

          <PlantCycleSteps day={day} />

          {day.trips.length > 0 ? (
            <section className="truck-day__activity">
              <button type="button" className="truck-day__activity-toggle" onClick={() => setActivityOpen(!activityOpen)}
                aria-expanded={activityOpen}>
                <span><i className="pi pi-history" aria-hidden="true" /> Actividad del día</span>
                <span>{tripsCountLabel(day.trips.length)} <i className={`pi ${activityOpen ? 'pi-angle-up' : 'pi-angle-down'}`} aria-hidden="true" /></span>
              </button>
              {activityOpen && (
                <ol className="truck-day__trips">
                  {day.trips.map(({ trip, number }) => (
                    <TripActivityItem
                      key={trip.idRecorrido}
                      trip={trip}
                      number={number}
                      selected={trip.idRecorrido === selectedTripId}
                      loading={trip.idRecorrido === loadingTripId}
                      adjusting={trip.idRecorrido === roadsTripId}
                      stops={trip.idRecorrido === selectedTripId ? selectedStops : null}
                      onSelect={() => onSelectTrip(trip)}
                    />
                  ))}
                </ol>
              )}
            </section>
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
