import { useState } from 'react';

import type { HistoryStop } from '../../historial/tipos/history.types';
import { tripFocus, useTripFocus } from '../hooks/tripFocus.store';
import type { TripRecord } from '../tipos/trip.types';
import { formatClockOffset, noSignalKilometers } from '../utilidades/trip-status.utils';
import { orderedStops } from '../utilidades/trip-playback';
import { formatDuration, formatTime } from '../utilidades/trips-format.utils';
import { formatCoordinates, type TruckDay } from '../utilidades/truck-day.utils';
import { TripActivityItem, tripNumber } from './TripActivityItem';

type Tab = 'actividad' | 'paradas' | 'gps';

const PLACE: Record<NonNullable<HistoryStop['locationType']>, string> = {
  SEDE: 'En sede', CLIENTE: 'Cliente', OTRA: 'Otro lugar', DESCONOCIDA: 'Lugar sin identificar',
};

interface Props {
  day: TruckDay;
  selectedTripId: number | null;
  loadingTripId: number | null;
  roadsTripId: number | null;
  selectedStops: HistoryStop[] | null;
  onSelectTrip: (trip: TripRecord) => void;
}

/** Detalle del camión en pestañas: Actividad (línea de tiempo), Paradas y GPS. */
export function TripDayTabs({ day, selectedTripId, loadingTripId, roadsTripId, selectedStops, onSelectTrip }: Props) {
  const [tab, setTab] = useState<Tab>('actividad');
  const [technical, setTechnical] = useState(false);
  const { stop: selectedStop } = useTripFocus();
  // Primero la primera salida del día
  const trips = [...day.trips].sort((a, b) => a.number - b.number);
  const selected = trips.find(({ trip }) => trip.idRecorrido === selectedTripId) ?? null;
  const stops = selected && selectedStops ? orderedStops(selectedStops) : null;
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'actividad', label: 'Actividad' },
    { id: 'paradas', label: `Paradas${stops ? ` (${stops.length})` : ''}` },
    { id: 'gps', label: 'GPS' },
  ];

  return (
    <div className="truck-tabs">
      <div className="truck-tabs__list" role="tablist" aria-label={`Detalle de ${day.plate}`}>
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
            id={`${day.plate}-tab-${item.id}`} aria-controls={`${day.plate}-panel-${item.id}`}
            onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </div>

      <div role="tabpanel" id={`${day.plate}-panel-${tab}`} aria-labelledby={`${day.plate}-tab-${tab}`}>
        {tab === 'actividad' && (
          <ol className="trip-list">
            {trips.map(({ trip, number }) => (
              <TripActivityItem key={trip.idRecorrido} trip={trip} number={number}
                selected={trip.idRecorrido === selectedTripId} loading={trip.idRecorrido === loadingTripId}
                adjusting={trip.idRecorrido === roadsTripId} defaultOpen={trips.length === 1}
                onSelect={() => onSelectTrip(trip)} />
            ))}
          </ol>
        )}

        {tab === 'paradas' && (
          !selected ? (
            <div className="truck-tabs__empty">
              <p>Elija un recorrido para ver sus paradas en orden y en el mapa.</p>
              {trips.map(({ trip, number }) => (
                <button key={trip.idRecorrido} type="button" className="trip-item__map" onClick={() => onSelectTrip(trip)}>
                  <i className="pi pi-map" aria-hidden="true" /> {tripNumber(number)} · {trip.cantidadParadas} paradas
                </button>
              ))}
            </div>
          ) : stops === null ? (
            <p className="truck-tabs__empty" role="status"><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Cargando paradas…</p>
          ) : stops.length === 0 ? (
            <p className="truck-tabs__empty">{tripNumber(selected.number)} no tuvo paradas.</p>
          ) : (
            <>
              <p className="truck-tabs__caption">{tripNumber(selected.number)} · toque una parada para verla en el mapa</p>
              <ol className="stop-list">
                {stops.map((stop, index) => {
                  const number = index + 1;
                  const place = stop.locationType === 'SEDE' && stop.sedeNombre ? stop.sedeNombre : PLACE[stop.locationType ?? 'DESCONOCIDA'];
                  return (
                    <li key={stop.start}>
                      <button type="button" className={`stop-row ${selectedStop === number ? 'is-selected' : ''}`}
                        aria-pressed={selectedStop === number}
                        onClick={() => {
                          tripFocus.selectStop(selectedStop === number ? null : number, 'panel');
                          tripFocus.setPlayTime(Date.parse(stop.start));
                        }}>
                        <span className="stop-row__number">{number}</span>
                        <span className="stop-row__main">
                          <strong>{formatTime(stop.start)} · {formatDuration(stop.seconds)}</strong>
                          <small>{place}{stop.detectionType === 'PROBABLE' ? ' · probable' : ''}</small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )
        )}

        {tab === 'gps' && (
          <div className="truck-gps">
            {trips.length === 0 && <p className="truck-tabs__empty">Sin recorridos: no hay datos de GPS del día.</p>}
            {trips.map(({ trip, number }) => {
              const noSignalKm = noSignalKilometers(trip);
              return (
                <section key={trip.idRecorrido} className="truck-gps__trip">
                  <h4>{tripNumber(number)}</h4>
                  <dl>
                    <div><dt>Cobertura GPS</dt><dd>{Math.round(trip.coberturaGpsPct ?? 0)}%</dd></div>
                    <div><dt>Cortes de señal</dt><dd>{trip.cantidadGaps}</dd></div>
                    <div><dt>Posiciones GPS</dt><dd>{trip.cantidadPuntos.toLocaleString('es-PE')}</dd></div>
                    {noSignalKm && <div><dt>Distancia sin señal</dt><dd>{noSignalKm} km (en línea recta)</dd></div>}
                  </dl>
                  {trip.desfaseRelojMin ? (
                    <p className="truck-gps__note">Hora corregida: el GPS de este camión marca {formatClockOffset(trip.desfaseRelojMin)} de más.</p>
                  ) : null}
                </section>
              );
            })}
            {trips.length > 0 && (
              <div className="truck-gps__technical">
                <button type="button" aria-expanded={technical} onClick={() => setTechnical((value) => !value)}>
                  Información técnica <i className={`pi ${technical ? 'pi-chevron-up' : 'pi-chevron-down'}`} aria-hidden="true" />
                </button>
                {technical && trips.map(({ trip, number }) => (
                  <dl key={trip.idRecorrido}>
                    <div><dt>{tripNumber(number)}</dt><dd>ID {trip.idRecorrido}</dd></div>
                    <div><dt>Salida (coordenadas)</dt><dd>{formatCoordinates(trip.salidaLatitud, trip.salidaLongitud) ?? 'Sin coordenadas'}</dd></div>
                    <div><dt>Versión del algoritmo</dt><dd>{trip.versionAlgoritmo ?? '—'}</dd></div>
                    <div><dt>Procesado</dt><dd>{new Date(trip.fechaProcesamientoUtc).toLocaleString('es-PE')}</dd></div>
                  </dl>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
