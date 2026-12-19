import { useMemo, useState } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { IconField } from 'primereact/iconfield';
import { InputIcon } from 'primereact/inputicon';
import { InputText } from 'primereact/inputtext';

import type { FleetFilter, FleetUnit } from '../tipos/fleet.types';
import { countByStatus, getUnitStatus, unitStatusLabel } from '../utilidades/unit-status.utils';

const tabs: Array<{ value: FleetFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'moving', label: 'En ruta' },
  { value: 'idle', label: 'Ralentí' },
  { value: 'stopped', label: 'Detenidas' },
];

interface FleetPanelProps {
  units: FleetUnit[];
  loading: boolean;
  onFocus: (unit: FleetUnit) => void;
  selectedUnitId?: string;
  filter: FleetFilter;
  onFilterChange: (filter: FleetFilter) => void;
}

export function FleetPanel({
  units,
  loading,
  onFocus,
  selectedUnitId,
  filter,
  onFilterChange,
}: FleetPanelProps) {
  const [search, setSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<string>('all');

  const counts = useMemo(() => countByStatus(units), [units]);

  // Distinct clients for dropdown
  const clientOptions = useMemo(() => {
    const clients = Array.from(
      new Set(
        units
          .map((u) => u.cliente?.trim())
          .filter((c): c is string => Boolean(c && c.length > 0)),
      ),
    ).sort();

    return [
      { label: 'Todos los clientes', value: 'all' },
      ...clients.map((c) => ({ label: c, value: c })),
    ];
  }, [units]);

  // Filtered units
  const filteredUnits = useMemo(() => {
    const term = search.trim().toLowerCase();

    return units.filter((unit) => {
      // Status filter
      const matchesStatus =
        filter === 'all' || getUnitStatus(unit) === filter;

      // Client filter
      const matchesClient =
        selectedClient === 'all' ||
        unit.cliente?.toLowerCase() === selectedClient.toLowerCase();

      // Search term
      const matchesSearch =
        term.length === 0 ||
        unit.placa.toLowerCase().includes(term) ||
        (unit.cliente?.toLowerCase().includes(term) ?? false) ||
        unit.idUnidad.toLowerCase().includes(term);

      return matchesStatus && matchesClient && matchesSearch;
    });
  }, [units, search, filter, selectedClient]);

  return (
    <section className="fleet-panel">
      {/* Header */}
      <header className="fleet-panel__head">
        <h2 className="fleet-panel__title">Unidades</h2>

        {/* Search */}
        <div className="fleet-panel__search-row">
          <IconField iconPosition="left" className="fleet-panel__search">
            <InputIcon className="pi pi-search" />
            <InputText
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar placa o cliente"
              aria-label="Buscar placa o cliente"
            />
          </IconField>
        </div>

        {/* Solo en móvil: en escritorio filtran los indicadores de la cabecera */}
        <div className="fleet-panel__tabs fleet-panel__tabs--mobile" role="group" aria-label="Filtrar unidades por estado">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={filter === tab.value}
              className={`fleet-tab ${filter === tab.value ? 'is-active' : ''}`}
              onClick={() => onFilterChange(tab.value)}
            >
              {tab.label} <span className="fleet-tab__count">{counts[tab.value]}</span>
            </button>
          ))}
        </div>

        {/* Subheader: counts & client dropdown */}
        <div className="fleet-panel__subbar">
          <span className="fleet-panel__units-count">
            {filteredUnits.length} de {counts.all} unidades
          </span>
          {clientOptions.length > 2 && (
            <Dropdown
              value={selectedClient}
              options={clientOptions}
              onChange={(e) => setSelectedClient(e.value as string)}
              className="fleet-panel__client-dropdown"
              aria-label="Filtrar por cliente"
            />
          )}
        </div>
      </header>

      {/* Units List */}
      <div className="fleet-panel__list" role="list">
        {loading && filteredUnits.length === 0 ? (
          <div className="fleet-panel__loading">
            <i className="pi pi-spin pi-spinner" aria-hidden="true" />
            <span>Cargando unidades...</span>
          </div>
        ) : filteredUnits.length === 0 ? (
          <div className="fleet-panel__empty">
            <i className="pi pi-info-circle" aria-hidden="true" />
            <span>No se encontraron unidades que coincidan.</span>
          </div>
        ) : (
          filteredUnits.map((unit) => {
            const isSelected = unit.idUnidad === selectedUnitId;
            const status = getUnitStatus(unit);

            return (
              <div
                key={unit.idUnidad}
                role="listitem"
                className={`fleet-item ${isSelected ? 'is-selected' : ''}`}
                onClick={() => onFocus(unit)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onFocus(unit);
                  }
                }}
              >
                <div className="fleet-item__main">
                  <span className="fleet-item__plate">{unit.placa}</span>
                  <div
                    className={`fleet-item__speed ${status === 'moving' ? 'is-moving' : 'is-stopped'}`}
                  >
                    <span>{unit.velocidad}</span>
                    <small>km/h</small>
                  </div>
                </div>

                <div className="fleet-item__sub">
                  <span className="fleet-item__client" title={unit.cliente ?? undefined}>
                    {unit.cliente ?? 'Sin cliente'}
                  </span>
                  <span className={`status-tag status-tag--${status}`}>{unitStatusLabel[status]}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
