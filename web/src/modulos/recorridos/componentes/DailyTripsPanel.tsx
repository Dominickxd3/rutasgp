import { useCallback, useMemo, useState } from 'react';

import { useAppState } from '../../../contexto/AppStateContext';
import { PhoneRoutesList } from '../../celulares/componentes/PhoneRoutesList';
import { useUnitPlaces } from '../../flota/hooks/useUnitPlaces';
import { useDailyTrips } from '../hooks/useDailyTrips';
import { usePlantStatus } from '../hooks/usePlantStatus';
import { useTruckSelection } from '../hooks/useTruckSelection';
import type { DailyTripsPanelProps } from '../tipos/daily-trips-panel.types';
import {
  addFleetTrucks, buildTruckDays, countByPlace, filterTruckDays, type PlaceFilter, type PlantPlace,
} from '../utilidades/truck-day.utils';
import { TripsSummaryCards } from './TripsSummaryCards';
import { TruckDayCard } from './TruckDayCard';
import './recorridos.scss';
import './recorridos-panel.scss';

/** «hoy» o «el 19/12», para los textos de las tarjetas. */
function dayLabel(date: string, today: string): string {
  if (date === today) return 'hoy';
  const [, month, day] = date.split('-');
  return `el ${day}/${month}`;
}

export function DailyTripsPanel({
  onVisualization,
  onActiveCountChange,
  onTripSelected,
  selectedTrip,
  liveEnabled = true,
}: DailyTripsPanelProps) {
  const {
    date, setDate, trips, loading, consolidating, error,
    selectedTripId, loadingTripId, roadsTripId, selectedStops, handleConsolidate, handleSelectTrip,
  } = useDailyTrips({ onVisualization, onActiveCountChange, onTripSelected, selectedTrip, liveEnabled });
  const plant = usePlantStatus(date);

  // Desde la ficha del vehículo llega ?placa=: la lista ya viene filtrada por esa placa
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('placa') ?? '');
  const [placeFilter, setPlaceFilter] = useState<PlaceFilter>('all');
  // Recorridos de camiones (GPS del proveedor) o rutas de los celulares GPSCamiones
  const [source, setSource] = useState<'trucks' | 'phones'>('trucks');
  const today = useMemo(() => new Date().toLocaleDateString('en-CA'), []);

  // Todos los camiones del GPS, aunque no hayan tenido actividad en la fecha
  const { units } = useAppState();
  const unitPlaces = useUnitPlaces();
  const fleet = useMemo(() => units.map((unit) => ({
    plate: unit.placa,
    // Su ubicación actual solo dice dónde está hoy; en otra fecha no se sabe
    place: date === today ? (unitPlaces.get(unit.idUnidad)?.kind === 'sede' ? 'PLANTA' : 'FUERA') as PlantPlace : null,
  })), [units, unitPlaces, date, today]);
  const days = useMemo(
    () => addFleetTrucks(buildTruckDays(trips, plant.movements), fleet),
    [trips, plant.movements, fleet],
  );
  const counts = useMemo(() => countByPlace(days), [days]);
  const visibleDays = useMemo(() => filterTruckDays(days, placeFilter, search), [days, placeFilter, search]);

  const tripPlate = trips.find((trip) => trip.idRecorrido === selectedTripId)?.placa;
  const clearTrip = useCallback(() => {
    onVisualization(null);
    onTripSelected?.(null);
  }, [onVisualization, onTripSelected]);
  // Una sola selección de vehículo, compartida con el mapa
  const selection = useTruckSelection({ days, visibleDays, tripPlate, clearTrip });

  const summaryLoading = (loading && trips.length === 0) || (plant.loading && plant.movements.length === 0);

  return (
    <section className="fleet-panel daily-trips-panel recorridos">
      <header className="daily-trips-header">
        <div className="daily-trips-top-bar">
          <h2 className="daily-trips-title">Recorridos del día</h2>
          <div className="daily-trips-date-controls">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="daily-trips-date-input" aria-label="Seleccionar fecha" />
            <button type="button" className="daily-trips-sync-btn" title="Actualizar y sincronizar"
              disabled={loading || consolidating} onClick={() => void handleConsolidate()}>
              <i className={`pi pi-sync ${loading || consolidating ? 'pi-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="daily-trips-source" role="tablist" aria-label="Tipo de recorrido">
          <button type="button" role="tab" aria-selected={source === 'trucks'}
            className={`daily-trips-source__btn ${source === 'trucks' ? 'is-active' : ''}`}
            onClick={() => setSource('trucks')}>
            <i className="pi pi-truck" aria-hidden="true" /> Camiones
          </button>
          <button type="button" role="tab" aria-selected={source === 'phones'}
            className={`daily-trips-source__btn ${source === 'phones' ? 'is-active' : ''}`}
            onClick={() => {
              setSource('phones');
              onVisualization(null);
              onTripSelected?.(null);
            }}>
            <i className="pi pi-mobile" aria-hidden="true" /> Celulares
          </button>
        </div>

        <div className="daily-trips-search-wrap">
          <i className="pi pi-search search-icon" aria-hidden="true" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            className="daily-trips-search-input" aria-label="Buscar"
            placeholder={source === 'phones' ? 'Buscar por celular, placa o usuario...' : 'Buscar placa o sede...'} />
          {search && (
            <button type="button" className="clear-search-btn" onClick={() => setSearch('')} title="Limpiar búsqueda">
              <i className="pi pi-times" aria-hidden="true" />
            </button>
          )}
        </div>

        {source === 'trucks' && (
          <TripsSummaryCards counts={counts} filter={placeFilter} onFilterChange={setPlaceFilter} loading={summaryLoading} />
        )}
        {source === 'phones' && (
          <div className="daily-trips-summary-line">
            <span>Celular en naranja · camión asignado en azul · ajustado a calles</span>
          </div>
        )}
      </header>

      <div className="daily-trips-list-container">
        {source === 'phones' && <PhoneRoutesList date={date} search={search} />}
        {source === 'trucks' && <>
          {error && <div className="trips-error-banner" role="alert">{error}</div>}
          {plant.error && (
            <div className="trips-error-banner" role="status">
              No se pudo saber quién está en planta; se usa el estado de los recorridos.
            </div>
          )}
          {summaryLoading && (
            <div className="trips-empty-message" role="status">
              <i className="pi pi-spin pi-spinner" aria-hidden="true" /> <span>Cargando camiones…</span>
            </div>
          )}
          {!summaryLoading && selection.listed.length === 0 && (
            <div className="trips-empty-message">
              <i className="pi pi-info-circle" aria-hidden="true" />
              <span>No hay camiones que coincidan con la búsqueda.</span>
            </div>
          )}
          <div className="truck-day-list">
            {selection.listed.map((day) => (
              <TruckDayCard
                key={day.plate}
                day={day}
                dayLabel={dayLabel(date, today)}
                expanded={selection.isOpen(day.plate)}
                onToggle={() => selection.toggle(day.plate)}
                unit={selection.unitOf(day.plate)}
                placeUnknown={day.placeUnknown ?? false}
                onCenter={selection.center}
                selectedTripId={selectedTripId}
                loadingTripId={loadingTripId}
                roadsTripId={roadsTripId}
                selectedStops={selectedStops}
                onSelectTrip={(trip) => void handleSelectTrip(trip)}
              />
            ))}
          </div>
        </>}
      </div>
    </section>
  );
}
