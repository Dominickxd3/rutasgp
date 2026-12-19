import { useMemo } from 'react';

import { formatIsoTime } from '../../../utilidades/format';
import type { FleetFilter, FleetUnit } from '../tipos/fleet.types';
import { countByStatus } from '../utilidades/unit-status.utils';

interface FleetOverviewProps {
  units: FleetUnit[];
  insideSede: number;
  updatedAt: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  filter: FleetFilter;
  onFilterChange: (filter: FleetFilter) => void;
}

const cards: Array<{ filter: FleetFilter; label: string }> = [
  { filter: 'all', label: 'Toda la flota' },
  { filter: 'moving', label: 'En ruta' },
  { filter: 'idle', label: 'En ralentí' },
  { filter: 'stopped', label: 'Detenidas' },
];

/** Cabecera de Monitoreo en vivo: los indicadores filtran la lista de unidades. */
export function FleetOverview({
  units, insideSede, updatedAt, isRefreshing, onRefresh, filter, onFilterChange,
}: FleetOverviewProps) {
  const counts = useMemo(() => countByStatus(units), [units]);

  return (
    <header className="fleet-overview">
      <div className="fleet-overview__bar">
        <h1>Monitoreo en vivo</h1>
        <span className="fleet-overview__updated">
          {updatedAt ? `Actualizado ${formatIsoTime(updatedAt)}` : 'Conectando con el GPS…'}
        </span>
        <button type="button" className="fleet-overview__refresh" onClick={onRefresh} disabled={isRefreshing}>
          <i className="pi pi-refresh" aria-hidden="true" /> Actualizar
        </button>
      </div>

      <div className="fleet-overview__cards" role="group" aria-label="Filtrar unidades por estado">
        {cards.map((card) => (
          <button
            key={card.filter}
            type="button"
            className={`fleet-stat ${filter === card.filter ? 'is-active' : ''}`}
            aria-pressed={filter === card.filter}
            onClick={() => onFilterChange(card.filter)}
          >
            <strong>{counts[card.filter]}</strong>
            <span className={`status-tag status-tag--${card.filter}`}>{card.label}</span>
          </button>
        ))}
        <div className="fleet-stat">
          <strong>{insideSede}</strong>
          <span className="status-tag">En la sede</span>
        </div>
      </div>
    </header>
  );
}
