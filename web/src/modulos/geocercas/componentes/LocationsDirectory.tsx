import { useMemo, useState } from 'react';

import { CATEGORY_LABEL, CATEGORY_SHORT, type MapStyleCategory } from '../configuracion/map-styles.config';
import { useDismiss } from '../../../compartido/hooks/useDismiss';
import type { LocationRow } from '../tipos/location.types';
import {
  filterLocations, KIND_LABEL, locationCounts, type LocationCategoryFilter, type LocationFilters, type LocationTab,
} from '../utilidades/locations.utils';
import { LocationRowMenu, type LocationRowActions } from './LocationRowMenu';
import './ubicaciones-panel.scss';

const PAGE_SIZE = 15;
const KIND_ICON = { sede: 'pi pi-building', cliente: 'pi pi-user', zona: 'pi pi-th-large' } as const;
const CATEGORIES: MapStyleCategory[] = ['sede', 'principal', 'directo', 'tercero', 'sin_clasificar', 'zona'];
const STATUS: Array<{ value: LocationFilters['status']; label: string }> = [
  { value: 'todas', label: 'Todos los estados' }, { value: 'activas', label: 'Activas' }, { value: 'inactivas', label: 'Inactivas' },
];

interface Props extends LocationRowActions {
  rows: LocationRow[];
  totalUnits: number;
  loading: boolean;
  error: string | null;
  mapVisible: boolean;
  onMapVisibleChange: (visible: boolean) => void;
  onNew: () => void;
  onImport: () => void;
  onExport: (rows: LocationRow[]) => void;
  /** Filtro de clasificación: lo comparte con la leyenda del mapa. */
  category: LocationCategoryFilter;
  onCategoryChange: (category: LocationCategoryFilter) => void;
  onStyles: () => void;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Directorio de ubicaciones (maestro): contadores, búsqueda, filtros y tabla. */
export function LocationsDirectory({
  rows, totalUnits, loading, error, mapVisible, onMapVisibleChange, onNew, onImport, onExport,
  category, onCategoryChange, onStyles, ...actions
}: Props) {
  const [filters, setFilters] = useState<LocationFilters>({ tab: 'todas', query: '', status: 'activas', shape: 'todas' });
  const [showFilters, setShowFilters] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useDismiss<HTMLDivElement>(moreOpen, () => setMoreOpen(false));
  const [page, setPage] = useState(0);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const counts = locationCounts(rows);
  const visible = useMemo(() => filterLocations(rows, { ...filters, category }), [rows, filters, category]);
  const visibleActive = visible.filter((row) => row.active).length;
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const pageRows = visible.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  // Clasificación, estado y geometría van en el panel de filtros
  const activeFilters = Number(filters.shape !== 'todas') + Number(filters.status !== 'activas') + Number(category !== 'todas');
  const update = (next: Partial<LocationFilters>) => { setFilters((value) => ({ ...value, ...next })); setPage(0); };

  const tabs: Array<{ value: LocationTab; label: string; count: number }> = [
    { value: 'todas', label: 'Todas', count: counts.total },
    { value: 'sede', label: 'Sedes', count: counts.sede },
    { value: 'cliente', label: 'Clientes', count: counts.cliente },
    { value: 'zona', label: 'Zonas', count: counts.zona },
  ];

  return (
    <section className="ubicaciones" aria-labelledby="ubicaciones-titulo">
      <header className="ubicaciones__head ubicaciones-panel__head">
        <div>
          <h2 id="ubicaciones-titulo">Ubicaciones</h2>
          <p>Gestión de ubicaciones y geocercas</p>
        </div>
        <div className="ubicaciones__more" ref={moreRef}>
          <button type="button" className="ubicaciones__tool" aria-label="Configuración del módulo" title="Configuración"
            aria-haspopup="menu" aria-expanded={moreOpen} onClick={() => setMoreOpen((value) => !value)}>
            <i className="pi pi-sliders-h" aria-hidden="true" />
          </button>
          {moreOpen && (
            <span className="ubicaciones__menu-list" role="menu" aria-label="Configuración del módulo">
              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); onStyles(); }}>
                <i className="pi pi-palette" aria-hidden="true" /> Estilos del mapa
              </button>
              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); onImport(); }}>
                <i className="pi pi-upload" aria-hidden="true" /> Importar desde CSV
              </button>
              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); onExport(visible); }}>
                <i className="pi pi-download" aria-hidden="true" /> Exportar {plural(visible.length, 'ubicación', 'ubicaciones')}
              </button>
            </span>
          )}
        </div>
      </header>

      <button type="button" className="ubicaciones__primary ubicaciones-panel__new" onClick={onNew}>
        <i className="pi pi-plus" aria-hidden="true" /> Nueva ubicación
      </button>

      {/* Resumen compacto: ubicaciones, sedes, clientes y ocupación de planta */}
      <div className="ubicaciones-panel__summary">
        <dl>
          <div><dt>Ubicaciones</dt><dd>{counts.total}</dd></div>
          <div><dt>Sedes</dt><dd>{counts.sede}</dd></div>
          <div><dt>Clientes</dt><dd>{counts.cliente}</dd></div>
        </dl>
        <div className="ubicaciones-panel__plant">
          <span><i className="pi pi-truck" aria-hidden="true" /> Vehículos en planta</span>
          <strong>{counts.inPlant}/{totalUnits}</strong>
          <span className="ubicaciones-panel__bar" aria-hidden="true">
            <i style={{ width: `${totalUnits ? Math.min(100, (counts.inPlant / totalUnits) * 100) : 0}%` }} />
          </span>
        </div>
      </div>

      <div className="ubicaciones-panel__search">
        <label className="ubicaciones__search">
          <i className="pi pi-search" aria-hidden="true" />
          <input type="search" value={filters.query} placeholder="Buscar ubicación, cliente, código o placa…"
            aria-label="Buscar ubicación" onChange={(event) => update({ query: event.target.value })} />
        </label>
        <button type="button" className="ubicaciones__tool ubicaciones-panel__filter-btn" aria-expanded={showFilters}
          aria-controls="ubicaciones-filtros" aria-label="Filtros" title="Filtros" onClick={() => setShowFilters((value) => !value)}>
          <i className="pi pi-filter" aria-hidden="true" />
          {activeFilters > 0 && <span className="ubicaciones-panel__badge">{activeFilters}</span>}
        </button>
      </div>

      {showFilters && (
        <div className="ubicaciones-panel__filters" id="ubicaciones-filtros">
          <label>Clasificación
            <select value={category}
              onChange={(event) => { onCategoryChange(event.target.value as LocationCategoryFilter); setPage(0); }}>
              <option value="todas">Todas</option>
              {CATEGORIES.map((item) => <option key={item} value={item}>{CATEGORY_SHORT[item]}</option>)}
            </select>
          </label>
          <label>Estado
            <select value={filters.status} onChange={(event) => update({ status: event.target.value as LocationFilters['status'] })}>
              {STATUS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label>Geometría
            <select value={filters.shape} onChange={(event) => update({ shape: event.target.value as LocationFilters['shape'] })}>
              <option value="todas">Todas</option><option value="polygon">Polígono</option><option value="circle">Círculo</option>
            </select>
          </label>
          {activeFilters > 0 && (
            <button type="button" className="ubicaciones__link" onClick={() => {
              onCategoryChange('todas');
              update({ status: 'activas', shape: 'todas' });
            }}>Quitar filtros</button>
          )}
        </div>
      )}

      <div className="ubicaciones-panel__tabs-row">
        <div className="ubicaciones-panel__kinds" role="radiogroup" aria-label="Tipo de ubicación">
          {tabs.filter((tab) => tab.value !== 'zona' || tab.count > 0).map((tab) => (
            <button key={tab.value} type="button" role="radio" aria-checked={filters.tab === tab.value}
              onClick={() => update({ tab: tab.value })}>{tab.label}</button>
          ))}
        </div>
        <div className="ubicaciones__segmented ubicaciones__view" role="group" aria-label="Vista">
          <button type="button" aria-pressed={!mapVisible} aria-label="Lista" title="Lista" onClick={() => onMapVisibleChange(false)}>
            <i className="pi pi-list" aria-hidden="true" />
          </button>
          <button type="button" aria-pressed={mapVisible} aria-label="Mapa" title="Lista junto al mapa" onClick={() => onMapVisibleChange(true)}>
            <i className="pi pi-map" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && <p className="ubicaciones__error" role="alert">{error}</p>}

      <div className="ubicaciones__table" role="table" aria-label="Ubicaciones">
        <div className="ubicaciones__row ubicaciones__row--head" role="row">
          <span role="columnheader">Ubicación</span>
          <span role="columnheader">Vehículos</span>
          <span role="columnheader">Estado</span><span role="columnheader">Acciones</span>
        </div>
        {loading && !rows.length && <p className="ubicaciones__empty" role="status">Cargando ubicaciones…</p>}
        {!loading && !visible.length && <p className="ubicaciones__empty">No hay ubicaciones con esos filtros.</p>}
        {pageRows.map((row) => (
          <div key={row.id} className={`ubicaciones__row ${row.active ? '' : 'is-inactive'}`} role="row">
            <button type="button" role="cell" className="ubicaciones__name" onClick={() => actions.onOpen(row)}>
              <span className={`ubicaciones__icon ubicaciones__icon--${row.kind}`} style={{ color: row.color }}>
                <i className={KIND_ICON[row.kind]} aria-hidden="true" />
              </span>
              <span className="ubicaciones__name-text">
                <strong title={row.name}>{row.name}</strong>
                <small title={`${KIND_LABEL[row.kind]} · ${row.subtitle}`}>
                  {row.kind === 'cliente' ? CATEGORY_LABEL[row.category] : KIND_LABEL[row.kind]} · {row.subtitle}{row.storage === 'navegador' ? ' · solo en este navegador' : ''}
                </small>
              </span>
            </button>
            <span role="cell" className="ubicaciones__num ubicaciones__vehicles" title={row.platesInside.join(', ')}>
              {row.vehiclesInside}
            </span>
            <span role="cell" className={`ubicaciones__status ${row.active ? 'is-on' : 'is-off'}`}>
              {row.active ? 'Activa' : 'Inactiva'}
            </span>
            <LocationRowMenu row={row} open={menuFor === row.id}
              onOpenChange={(open) => setMenuFor(open ? row.id : null)} {...actions} />
          </div>
        ))}
      </div>

      <footer className="ubicaciones__foot">
        <span>{plural(visible.length, 'ubicación registrada', 'ubicaciones registradas')}</span>
        {pages > 1 && (
          <span className="ubicaciones__pager">
            <button type="button" aria-label="Página anterior" disabled={current === 0} onClick={() => setPage(current - 1)}>
              <i className="pi pi-chevron-left" aria-hidden="true" />
            </button>
            <span>{current + 1} / {pages}</span>
            <button type="button" aria-label="Página siguiente" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
              <i className="pi pi-chevron-right" aria-hidden="true" />
            </button>
          </span>
        )}
        <span>{plural(visibleActive, 'activa', 'activas')}</span>
      </footer>
    </section>
  );
}
