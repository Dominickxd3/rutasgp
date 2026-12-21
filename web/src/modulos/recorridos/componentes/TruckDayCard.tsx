import type { FleetUnit } from '../../flota/tipos/fleet.types';
import type { HistoryStop } from '../../historial/tipos/history.types';
import { formatNumber, unitSignalDate } from '../../../utilidades/format';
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
  /** Posición en vivo del camión, si el GPS lo reporta. */
  unit?: FleetUnit | null;
  /** Sin salidas ni movimientos en la fecha: no se muestra si está en planta. */
  placeUnknown?: boolean;
  onCenter?: (unit: FleetUnit) => void;
}

const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Último dato que reporta el GPS del camión (no depende de la fecha consultada). */
function LiveData({ unit }: { unit: FleetUnit }) {
  const signal = unitSignalDate(unit.fecha);
  const rows = [
    ['Velocidad registrada', `${unit.velocidad} km/h`],
    ['Voltaje reportado', unit.bateria === null ? '—' : `${formatNumber(unit.bateria)} V`],
    ['Kilometraje reportado', unit.kilometraje === null ? '—' : `${formatNumber(unit.kilometraje, 0)} km`],
    ['Última señal', signal ? clock.format(signal) : 'Sin dato'],
  ];
  return (
    <dl className="truck-live" aria-label="Último reporte del GPS">
      {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}

const PLACE_LABEL = { FUERA: 'Fuera de planta', PLANTA: 'En planta' } as const;

/** Ficha por camión: resumen en una línea y, al abrirla, sus métricas y el detalle en pestañas. */
export function TruckDayCard({
  day, dayLabel, expanded, onToggle, selectedTripId, loadingTripId, roadsTripId = null, selectedStops, onSelectTrip,
  unit = null, placeUnknown = false, onCenter,
}: Props) {
  const placeClass = `truck-day__place truck-day__place--${day.place === 'FUERA' ? 'outside' : 'plant'}`;
  const panelId = `truck-day-${day.plate}`;
  const metrics = truckDayMetrics(day, Date.now());
  const registered = `${tripsCountLabel(day.trips.length)} ${day.trips.length === 1 ? 'registrado' : 'registrados'} ${dayLabel}`;

  return (
    <article className={`truck-day ${expanded ? 'is-expanded' : ''}`} data-truck={day.plate.trim().toUpperCase()}>
      <button type="button" className="truck-day__summary" onClick={onToggle} aria-expanded={expanded} aria-controls={panelId}>
        <span className="truck-day__icon"><i className="pi pi-truck" aria-hidden="true" /></span>
        <span className="truck-day__title">
          <strong>{day.plate}</strong>
          <span>{expanded && day.trips.length > 0 ? registered : truckSubtitle(day, formatTime)}</span>
        </span>
        {!placeUnknown && <span className={placeClass}>{PLACE_LABEL[day.place]}</span>}
        <i className={`pi ${expanded ? 'pi-chevron-up' : 'pi-chevron-right'} truck-day__chevron`} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="truck-day__body" id={panelId}>
          {unit && <LiveData unit={unit} />}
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
            <div className="truck-day__none" role="status">
              <i className="pi pi-share-alt" aria-hidden="true" />
              <strong>Sin recorridos registrados</strong>
              <span>
                {day.place === 'FUERA' && !placeUnknown
                  ? 'Ya estaba fuera de planta al empezar el día y no registró salidas.'
                  : 'No se registraron salidas de planta en la fecha seleccionada.'}
              </span>
            </div>
          )}
          {unit && onCenter && (
            <button type="button" className="truck-day__center" onClick={() => onCenter(unit)}>
              <i className="pi pi-compass" aria-hidden="true" /> Centrar vehículo
            </button>
          )}
        </div>
      )}
    </article>
  );
}
