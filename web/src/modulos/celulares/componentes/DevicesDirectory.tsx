import { useMemo, useState } from 'react';

import type { MobileDevice } from '../servicios/mobile-devices.service';
import { CONDITION, deviceCounts, filterDevices, type DeviceCondition, type DeviceFilters, type DeviceScope } from '../utilidades/device-status';
import { DeviceCard } from './DeviceCard';
import type { DeviceAction } from './DeviceMenu';
import { DevicesTable } from './DevicesTable';

const CONDITIONS = (Object.keys(CONDITION) as DeviceCondition[]).filter((id) => id !== 'retirado');

interface Props {
  devices: MobileDevice[];
  now: number;
  loading: boolean;
  saving: boolean;
  error: string | null;
  table: boolean;
  /** Los filtros viven en la página: se conservan al volver de una ficha. */
  filters: DeviceFilters;
  onFiltersChange: (change: Partial<DeviceFilters>) => void;
  onTableChange: (table: boolean) => void;
  onOpen: (device: MobileDevice) => void;
  onAction: (action: DeviceAction, device: MobileDevice) => void;
}

/** Directorio de celulares: indicadores que filtran, búsqueda, orden y lista o tabla. */
export function DevicesDirectory({
  devices, now, loading, saving, error, table, filters, onFiltersChange, onTableChange, onOpen, onAction,
}: Props) {
  const [showFilters, setShowFilters] = useState(false);
  const counts = useMemo(() => deviceCounts(devices, now), [devices, now]);
  const visible = useMemo(() => filterDevices(devices, filters, now), [devices, filters, now]);
  const kpis: Array<{ scope: DeviceScope; label: string; icon: string; value: number }> = [
    { scope: 'todos', label: 'Registrados', icon: 'pi-mobile', value: counts.todos },
    { scope: 'asignados', label: 'Asignados', icon: 'pi-truck', value: counts.asignados },
    { scope: 'sin_asignar', label: 'Sin asignar', icon: 'pi-user-minus', value: counts.sin_asignar },
    { scope: 'sin_gps', label: 'Sin GPS reciente', icon: 'pi-map-marker', value: counts.sin_gps },
  ];
  const total = filters.retired ? counts.retirados : counts.todos;

  return (
    <>
      {!filters.retired && (
        <div className="celulares__kpis" role="group" aria-label="Resumen: elija uno para filtrar">
          {kpis.map((kpi) => (
            <button key={kpi.scope} type="button" aria-pressed={filters.scope === kpi.scope}
              className={kpi.scope === 'sin_gps' && kpi.value > 0 ? 'is-warn' : undefined}
              onClick={() => onFiltersChange({ scope: filters.scope === kpi.scope ? 'todos' : kpi.scope })}>
              <span><i className={`pi ${kpi.icon}`} aria-hidden="true" /> {kpi.label}</span>
              <strong>{kpi.value}</strong>
            </button>
          ))}
        </div>
      )}

      <div className="celulares__toolbar">
        <label className="celulares__search">
          <i className="pi pi-search" aria-hidden="true" />
          <input type="search" value={filters.query} placeholder="Placa, modelo, usuario, IMEI…"
            aria-label="Buscar celular por placa, modelo, usuario, Android ID, IMEI o número de serie"
            onChange={(event) => onFiltersChange({ query: event.target.value })} />
        </label>
        {!filters.retired && (
          <button type="button" className="celulares__tool celulares__filter-btn" aria-label="Filtros" title="Filtros"
            aria-expanded={showFilters} aria-controls="celulares-filtros" onClick={() => setShowFilters((value) => !value)}>
            <i className="pi pi-filter" aria-hidden="true" />
            {filters.condition !== 'todas' && <span className="celulares__badge">1</span>}
          </button>
        )}
      </div>

      {showFilters && !filters.retired && (
        <div className="celulares__filters" id="celulares-filtros">
          <label>Estado
            <select value={filters.condition}
              onChange={(event) => onFiltersChange({ condition: event.target.value as DeviceFilters['condition'] })}>
              <option value="todas">Todos los estados</option>
              {CONDITIONS.map((id) => <option key={id} value={id}>{CONDITION[id].label}</option>)}
            </select>
          </label>
          {(filters.condition !== 'todas' || filters.scope !== 'todos') && (
            <button type="button" className="celulares__link" onClick={() => onFiltersChange({ condition: 'todas', scope: 'todos' })}>
              Quitar filtros
            </button>
          )}
        </div>
      )}

      <div className="celulares__order">
        <select value={filters.sort} aria-label="Ordenar celulares"
          onChange={(event) => onFiltersChange({ sort: event.target.value as DeviceFilters['sort'] })}>
          <option value="prioridad">Por prioridad</option>
          <option value="comunicacion">Comunicación más reciente</option>
          <option value="placa">Por placa</option>
        </select>
        <div className="celulares__segmented" role="group" aria-label="Vista">
          <button type="button" aria-pressed={!table} onClick={() => onTableChange(false)}>
            <i className="pi pi-list" aria-hidden="true" /> Lista
          </button>
          <button type="button" aria-pressed={table} onClick={() => onTableChange(true)}>
            <i className="pi pi-table" aria-hidden="true" /> Tabla
          </button>
        </div>
      </div>

      {error && <p className="celulares__error" role="alert">{error}</p>}

      {loading && !devices.length ? <p className="celulares__empty" role="status">Cargando celulares…</p>
        : !visible.length ? (
          <p className="celulares__empty">
            {filters.retired && !counts.retirados ? 'No hay celulares retirados.'
              : !devices.length ? 'Aún no se conecta ningún celular. Aparecerá aquí cuando inicie sesión en RUTAS GP.'
                : 'Ningún celular coincide con la búsqueda.'}
          </p>
        ) : table ? <DevicesTable devices={visible} now={now} saving={saving} onOpen={onOpen} onAction={onAction} />
          : (
            <div className="celulares__list" role="list">
              {visible.map((device) => (
                <DeviceCard key={device.deviceId} device={device} now={now} saving={saving} onOpen={onOpen} onAction={onAction} />
              ))}
            </div>
          )}

      <footer className="celulares__foot">
        <span>
          {visible.length !== total ? `${visible.length} de ${total}` : total}{' '}
          {total === 1 ? 'dispositivo' : 'dispositivos'}{filters.retired ? (total === 1 ? ' retirado' : ' retirados') : ''}
        </span>
        <button type="button" className="celulares__link"
          onClick={() => onFiltersChange({ retired: !filters.retired, scope: 'todos', condition: 'todas' })}>
          {filters.retired ? 'Ver activos' : `Ver retirados (${counts.retirados})`}
        </button>
      </footer>
    </>
  );
}
