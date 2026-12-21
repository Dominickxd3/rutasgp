import { useMemo, useState } from 'react';

import { formatArea } from '../../../utilidades/format';
import type { LocationRow } from '../tipos/location.types';
import {
  filterLocations, KIND_LABEL, locationCounts, type LocationFilters, type LocationTab,
} from '../utilidades/locations.utils';

const PAGE_SIZE = 15;
const KIND_ICON = { sede: 'pi pi-building', cliente: 'pi pi-map-marker', zona: 'pi pi-th-large' } as const;

interface Props {
  rows: LocationRow[];
  totalUnits: number;
  loading: boolean;
  error: string | null;
  mapVisible: boolean;
  onToggleMap: () => void;
  onOpen: (row: LocationRow) => void;
  onEdit: (row: LocationRow) => void;
  onToggleActive: (row: LocationRow) => void;
  onNew: () => void;
  onImport: () => void;
  onExport: (rows: LocationRow[]) => void;
}

/** Directorio de ubicaciones: contadores, búsqueda, pestañas y tabla paginada. */
export function LocationsDirectory({
  rows, totalUnits, loading, error, mapVisible, onToggleMap, onOpen, onEdit, onToggleActive, onNew, onImport, onExport,
}: Props) {
  const [filters, setFilters] = useState<LocationFilters>({ tab: 'todas', query: '', status: 'todas', shape: 'todas' });
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const counts = locationCounts(rows);
  const visible = useMemo(() => filterLocations(rows, filters), [rows, filters]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const pageRows = visible.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const activeFilters = Number(filters.status !== 'todas') + Number(filters.shape !== 'todas');
  const update = (next: Partial<LocationFilters>) => { setFilters((value) => ({ ...value, ...next })); setPage(0); };

  const tabs: Array<{ value: LocationTab; label: string; count: number }> = [
    { value: 'todas', label: 'Todas', count: counts.total },
    { value: 'sede', label: 'Sedes', count: counts.sede },
    { value: 'cliente', label: 'Clientes', count: counts.cliente },
    { value: 'zona', label: 'Zonas', count: counts.zona },
  ];

  return (
    <section className="ubicaciones" aria-labelledby="ubicaciones-titulo">
      <header className="ubicaciones__head">
        <div>
          <h2 id="ubicaciones-titulo">Ubicaciones y geocercas</h2>
          <p>Administra las ubicaciones de tu operación logística.</p>
        </div>
        <button type="button" className="ubicaciones__primary" onClick={onNew}>
          <i className="pi pi-plus" aria-hidden="true" /> Nueva ubicación
        </button>
      </header>

      <div className="ubicaciones__kpis">
        <div><i className="pi pi-map-marker" aria-hidden="true" /><strong>{counts.total}</strong><span>Ubicaciones</span></div>
        <div><i className="pi pi-building" aria-hidden="true" /><strong>{counts.sede}</strong><span>Geocercas de sede</span></div>
        <div><i className="pi pi-users" aria-hidden="true" /><strong>{counts.cliente}</strong><span>Clientes</span></div>
        <div><i className="pi pi-truck" aria-hidden="true" /><strong>{counts.inPlant}/{totalUnits}</strong><span>En planta</span></div>
      </div>

      <div className="ubicaciones__toolbar">
        <label className="ubicaciones__search">
          <i className="pi pi-search" aria-hidden="true" />
          <input type="search" value={filters.query} placeholder="Buscar ubicación, cliente, código o placa…"
            aria-label="Buscar ubicación" onChange={(event) => update({ query: event.target.value })} />
        </label>
        <button type="button" className="ubicaciones__tool" aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
          <i className="pi pi-filter" aria-hidden="true" /> Filtros{activeFilters ? ` (${activeFilters})` : ''}
        </button>
        <button type="button" className="ubicaciones__tool" onClick={onImport} title="Importar desde CSV">
          <i className="pi pi-upload" aria-hidden="true" /><span className="ubicaciones__tool-text">Importar</span>
        </button>
        <button type="button" className="ubicaciones__tool" onClick={() => onExport(visible)} title="Exportar a Excel"
          aria-label="Exportar a Excel">
          <i className="pi pi-download" aria-hidden="true" />
        </button>
      </div>

      {showFilters && (
        <div className="ubicaciones__filters">
          <label>Estado
            <select value={filters.status} onChange={(event) => update({ status: event.target.value as LocationFilters['status'] })}>
              <option value="todas">Todas</option><option value="activas">Activas</option><option value="inactivas">Inactivas</option>
            </select>
          </label>
          <label>Geometría
            <select value={filters.shape} onChange={(event) => update({ shape: event.target.value as LocationFilters['shape'] })}>
              <option value="todas">Todas</option><option value="polygon">Polígono</option><option value="circle">Círculo</option>
            </select>
          </label>
        </div>
      )}

      <div className="ubicaciones__tabs-row">
        <div className="ubicaciones__tabs" role="tablist" aria-label="Tipo de ubicación">
          {tabs.map((tab) => (
            <button key={tab.value} type="button" role="tab" aria-selected={filters.tab === tab.value}
              onClick={() => update({ tab: tab.value })}>{tab.label} <span>({tab.count})</span></button>
          ))}
        </div>
        <button type="button" className="ubicaciones__tool ubicaciones__map-toggle" aria-pressed={mapVisible} onClick={onToggleMap}>
          <i className={mapVisible ? 'pi pi-list' : 'pi pi-map'} aria-hidden="true" /> {mapVisible ? 'Solo lista' : 'Ver mapa'}
        </button>
      </div>

      {error && <p className="ubicaciones__error" role="alert">{error}</p>}

      <div className="ubicaciones__table" role="table" aria-label="Ubicaciones">
        <div className="ubicaciones__row ubicaciones__row--head" role="row">
          <span role="columnheader">Ubicación</span><span role="columnheader">Tipo</span>
          <span role="columnheader">Superficie</span><span role="columnheader">Vehículos</span>
          <span role="columnheader">Estado</span><span role="columnheader"><span className="sr-only">Acciones</span></span>
        </div>
        {loading && !rows.length && <p className="ubicaciones__empty" role="status">Cargando ubicaciones…</p>}
        {!loading && !visible.length && <p className="ubicaciones__empty">No hay ubicaciones con esos filtros.</p>}
        {pageRows.map((row) => (
          <div key={row.id} className={`ubicaciones__row ${row.active ? '' : 'is-inactive'}`} role="row">
            <button type="button" role="cell" className="ubicaciones__name" onClick={() => onOpen(row)}>
              <span className={`ubicaciones__icon ubicaciones__icon--${row.kind}`} style={{ color: row.color }}>
                <i className={KIND_ICON[row.kind]} aria-hidden="true" />
              </span>
              <span className="ubicaciones__name-text">
                <strong title={row.name}>{row.name}</strong>
                <small title={row.subtitle}>{row.subtitle}{row.storage === 'navegador' ? ' · solo en este navegador' : ''}</small>
              </span>
            </button>
            <span role="cell" className="ubicaciones__kind">{KIND_LABEL[row.kind]}</span>
            <span role="cell" className="ubicaciones__num">{formatArea(row.areaM2)}</span>
            <span role="cell" className="ubicaciones__num" title={row.platesInside.join(', ')}>{row.vehiclesInside}</span>
            <span role="cell" className={`ubicaciones__status ${row.active ? 'is-on' : 'is-off'}`}>
              {row.active ? 'Activa' : 'Inactiva'}
            </span>
            <span role="cell" className="ubicaciones__menu">
              <button type="button" aria-label={`Acciones de ${row.name}`} aria-expanded={menuFor === row.id}
                onClick={() => setMenuFor((id) => (id === row.id ? null : row.id))}>
                <i className="pi pi-ellipsis-h" aria-hidden="true" />
              </button>
              {menuFor === row.id && (
                <span className="ubicaciones__menu-list" role="menu" onMouseLeave={() => setMenuFor(null)}>
                  <button type="button" role="menuitem" onClick={() => { setMenuFor(null); onOpen(row); }}>Ver ficha</button>
                  {row.editable && row.active && (
                    <button type="button" role="menuitem" onClick={() => { setMenuFor(null); onEdit(row); }}>Editar</button>
                  )}
                  {row.editable && (
                    <button type="button" role="menuitem" onClick={() => { setMenuFor(null); onToggleActive(row); }}>
                      {row.active ? 'Desactivar' : 'Activar'}
                    </button>
                  )}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>

      <footer className="ubicaciones__foot">
        <span>Mostrando {visible.length} {visible.length === 1 ? 'ubicación' : 'ubicaciones'}</span>
        <span className="ubicaciones__pager">
          <button type="button" aria-label="Página anterior" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <i className="pi pi-chevron-left" aria-hidden="true" />
          </button>
          <span>{current + 1} / {pages}</span>
          <button type="button" aria-label="Página siguiente" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            <i className="pi pi-chevron-right" aria-hidden="true" />
          </button>
        </span>
      </footer>
    </section>
  );
}
