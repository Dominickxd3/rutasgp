import { useMemo } from 'react';

import { formatIsoTime } from '../../../utilidades/format';
import type { FleetFilter, FleetUnit } from '../tipos/fleet.types';
import { useUnitPlaces } from '../hooks/useUnitPlaces';
import { countByStatus } from '../utilidades/unit-status.utils';

interface FleetOverviewProps {
  units: FleetUnit[];
  updatedAt: string | null;
  stale: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  filter: FleetFilter;
  onFilterChange: (filter: FleetFilter) => void;
}

const cards: Array<{ filter: FleetFilter; label: string; icon: string }> = [
  { filter: 'all', label: 'Total flota', icon: 'pi-truck' },
  { filter: 'moving', label: 'En movimiento', icon: 'pi-send' },
  { filter: 'idle', label: 'Parado con motor encendido', icon: 'pi-stopwatch' },
  { filter: 'stopped', label: 'Motor apagado', icon: 'pi-stop-circle' },
  { filter: 'sede', label: 'En sede', icon: 'pi-building' },
];

function percent(value: number, total: number): string {
  return `${total ? ((value / total) * 100).toFixed(1) : '0.0'}%`;
}

/** Cabecera de Monitoreo en vivo: cada indicador filtra la lista (otro clic lo quita). */
export function FleetOverview({
  units, updatedAt, stale, isRefreshing, onRefresh, filter, onFilterChange,
}: FleetOverviewProps) {
  const places = useUnitPlaces();
  const counts = useMemo(() => {
    const byStatus = countByStatus(units);
    const sede = units.filter((unit) => places.get(unit.idUnidad)?.kind === 'sede').length;
    return { ...byStatus, sede };
  }, [units, places]);
  const live = Boolean(updatedAt) && !stale;

  return (
    <header className="fleet-overview">
      <div className="fleet-overview__bar">
        <div className="fleet-overview__title">
          <h1>Monitoreo en vivo</h1>
          <p>Seguimiento de la flota vehicular</p>
        </div>
        <div className="fleet-overview__sync" role="status">
          <span className={`fleet-overview__live ${live ? 'is-live' : 'is-late'}`}>
            <i aria-hidden="true" /> {updatedAt ? (live ? 'En tiempo real' : 'Datos con retraso') : 'Conectando con el GPS…'}
          </span>
          {updatedAt && <small>Última actualización: {formatIsoTime(updatedAt)}</small>}
        </div>
        <button type="button" className="fleet-overview__refresh" onClick={onRefresh} disabled={isRefreshing}
          aria-label="Actualizar posiciones" title="Actualizar posiciones">
          <i className={`pi pi-refresh ${isRefreshing ? 'pi-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <div className="fleet-overview__cards" role="group" aria-label="Filtrar vehículos">
        {cards.map((card) => (
          <button
            key={card.filter}
            type="button"
            className={`fleet-stat fleet-stat--${card.filter} ${filter === card.filter ? 'is-active' : ''}`}
            aria-pressed={filter === card.filter}
            onClick={() => onFilterChange(filter === card.filter ? 'all' : card.filter)}
          >
            <i className={`pi ${card.icon}`} aria-hidden="true" />
            <strong key={counts[card.filter]}>{counts[card.filter]}</strong>
            <span>{card.label}</span>
          </button>
        ))}
      </div>

      <div className="fleet-overview__share" aria-hidden={counts.all === 0}>
        <div className="fleet-overview__track">
          <i className="is-moving" style={{ width: percent(counts.moving, counts.all) }} />
          <i className="is-idle" style={{ width: percent(counts.idle, counts.all) }} />
          <i className="is-stopped" style={{ width: percent(counts.stopped, counts.all) }} />
        </div>
        <div className="fleet-overview__share-text">
          <span>{percent(counts.moving, counts.all)} en movimiento</span>
          <span>{percent(counts.stopped, counts.all)} con motor apagado</span>
        </div>
      </div>
    </header>
  );
}
