import { useMemo, useState } from 'react';

import type { FleetFilter, FleetUnit } from '../tipos/fleet.types';
import type { UnitPlace } from '../utilidades/unit-location.utils';
import { placeDetail, placeLabel } from '../utilidades/unit-location.utils';
import {
  communicationLabel, communicationState, countByStatus, getUnitStatus, unitStatusLabel,
} from '../utilidades/unit-status.utils';
import { unitSignalDate } from '../../../utilidades/format';
import { UnitSheet } from './UnitSheet';
import './fleet-panel.scss';

type SortKey = 'placa' | 'velocidad' | 'senal';

const filters: Array<{ value: FleetFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'moving', label: 'En movimiento' },
  { value: 'idle', label: 'Parado con motor encendido' },
  { value: 'stopped', label: 'Motor apagado' },
  { value: 'sede', label: 'En sede' },
];

const filterLabel: Record<FleetFilter, string> = {
  all: '', moving: 'en movimiento', idle: 'paradas con motor encendido', stopped: 'con motor apagado', sede: 'en sede',
};

interface FleetPanelProps {
  units: FleetUnit[];
  places: Map<string, UnitPlace>;
  loading: boolean;
  onFocus: (unit: FleetUnit) => void;
  selectedUnit: FleetUnit | null;
  onCloseUnit: () => void;
  filter: FleetFilter;
  onFilterChange: (filter: FleetFilter) => void;
}

function signalTime(unit: FleetUnit): number {
  return unitSignalDate(unit.fecha)?.getTime() ?? 0;
}

export function FleetPanel({
  units, places, loading, onFocus, selectedUnit, onCloseUnit, filter, onFilterChange,
}: FleetPanelProps) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('placa');
  const counts = useMemo(() => countByStatus(units), [units]);
  const now = Date.now();

  const visibleUnits = useMemo(() => {
    const term = search.trim().toLowerCase();
    return units
      .filter((unit) => {
        const place = places.get(unit.idUnidad);
        const matchesFilter = filter === 'all'
          || (filter === 'sede' ? place?.kind === 'sede' : getUnitStatus(unit) === filter);
        const matchesSearch = term.length === 0
          || unit.placa.toLowerCase().includes(term)
          || (unit.cliente?.toLowerCase().includes(term) ?? false)
          || (place?.name?.toLowerCase().includes(term) ?? false)
          || unit.idUnidad.toLowerCase().includes(term);
        return matchesFilter && matchesSearch;
      })
      .sort((a, b) => {
        if (sort === 'velocidad') return b.velocidad - a.velocidad || a.placa.localeCompare(b.placa);
        if (sort === 'senal') return signalTime(b) - signalTime(a);
        return a.placa.localeCompare(b.placa);
      });
  }, [units, places, search, filter, sort]);

  // Ficha del vehículo elegido, con sus datos al día
  const current = selectedUnit ? units.find((unit) => unit.idUnidad === selectedUnit.idUnidad) ?? selectedUnit : null;
  if (current) {
    return <UnitSheet unit={current} place={places.get(current.idUnidad)} onClose={onCloseUnit} />;
  }

  return (
    <section className="vehicles" aria-labelledby="vehiculos-titulo">
      <header className="vehicles__head">
        <h2 id="vehiculos-titulo">Vehículos <sup>{counts.all}</sup></h2>
      </header>

      <label className="vehicles__search">
        <i className="pi pi-search" aria-hidden="true" />
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar placa, cliente o ubicación…" aria-label="Buscar vehículo" />
      </label>

      {/* Solo en móvil: en escritorio filtran los indicadores de la cabecera */}
      <div className="vehicles__filters" role="group" aria-label="Filtrar vehículos">
        {filters.map((item) => (
          <button key={item.value} type="button" aria-pressed={filter === item.value}
            onClick={() => onFilterChange(item.value)}>{item.label}</button>
        ))}
      </div>

      <div className="vehicles__subbar">
        <span>
          {filter === 'all' && !search
            ? `${counts.all} unidades registradas`
            : `${visibleUnits.length} de ${counts.all} unidades${filter === 'all' ? '' : ` ${filterLabel[filter]}`}`}
          {filter !== 'all' && (
            <button type="button" className="vehicles__clear" onClick={() => onFilterChange('all')}>Quitar filtro</button>
          )}
        </span>
        <label className="vehicles__sort">
          <span>Ordenar por</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Ordenar por">
            <option value="placa">Placa</option>
            <option value="velocidad">Velocidad</option>
            <option value="senal">Última señal</option>
          </select>
        </label>
      </div>

      <ul className="vehicles__list">
        {loading && visibleUnits.length === 0 ? (
          <li className="vehicles__empty" role="status"><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Cargando vehículos…</li>
        ) : visibleUnits.length === 0 ? (
          <li className="vehicles__empty">No hay vehículos que coincidan.</li>
        ) : visibleUnits.map((unit) => {
          const status = getUnitStatus(unit);
          const comm = communicationState(unit.fecha, now);
          const place = places.get(unit.idUnidad);
          return (
            <li key={unit.idUnidad}>
              <button type="button" className="vehicle-row" onClick={() => onFocus(unit)}
                title={`${unit.placa} · ${placeDetail(place)}${unit.cliente ? ` · ${unit.cliente}` : ''}`}>
                <span className="vehicle-row__icon" aria-hidden="true"><i className="pi pi-truck" /></span>
                <span className="vehicle-row__main">
                  <strong>{unit.placa}</strong>
                  {comm === 'offline'
                    ? <span className="unit-dot unit-dot--offline">{communicationLabel.offline}</span>
                    : <span className={`unit-dot unit-dot--${status}`}>{unitStatusLabel[status]}</span>}
                </span>
                <span className="vehicle-row__side">
                  <span className="vehicle-row__speed"><strong>{unit.velocidad}</strong> km/h</span>
                  <span className="vehicle-row__place">{placeLabel(place)}</span>
                </span>
                <i className="pi pi-chevron-right vehicle-row__go" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
