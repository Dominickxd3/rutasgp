import { Suspense, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AppSidebar } from './componentes/AppSidebar';
import { KpisModal } from './componentes/KpisModal';
import { useAppState } from '../contexto/AppStateContext';
import { MonitoringMap } from '../modulos/monitoreo/componentes/MonitoringMap';
import { createNavigation } from './configuracion/navigation.config';
import { useSidebarLayout } from './hooks/useSidebarLayout';
import { MobileNavigationBar } from './componentes/MobileNavigationBar';
import { FleetOverview } from '../modulos/flota/componentes/FleetOverview';
import type { FleetFilter } from '../modulos/flota/tipos/fleet.types';

export function AppLayout() {
  const location = useLocation();
  const {
    snapshot,
    units,
    error,
    isRefreshing,
    refresh,
    activeTripsCount,
    unitsInsideSede,
    setSelectedTrip,
    setHistory,
    setSelectedUnit,
    fitAll,
  } = useAppState();

  // Si el usuario cambia a "Monitoreo en vivo" (/monitoreo/flota), deselecciona la ruta previa y encuadra todos los camiones
  useEffect(() => {
    if (location.pathname.startsWith('/monitoreo/flota')) {
      setSelectedTrip(null);
      setHistory(null);
      setSelectedUnit(null);
      fitAll();
    }
  }, [location.pathname, setSelectedTrip, setHistory, setSelectedUnit, fitAll]);

  const { isDesktop, collapsed, setCollapsed, mobileOpen, setMobileOpen } =
    useSidebarLayout();

  const [panelOpen, setPanelOpen] = useState(true);
  const [kpisOpen, setKpisOpen] = useState(false);
  const [fleetFilter, setFleetFilter] = useState<FleetFilter>('all');
  const isFleet = location.pathname.startsWith('/monitoreo/flota');
  // La bandeja de despacho ocupa todo el espacio; el mapa se abre solo cuando se pide
  const isDispatch = location.pathname.startsWith('/distribucion/asignacion');
  const [dispatchMap, setDispatchMap] = useState(false);
  // Ubicaciones: el directorio ocupa todo el ancho; la ficha y el editor van junto al mapa
  const isLocations = location.pathname.startsWith('/monitoreo/geocercas');
  const [locationsFull, setLocationsFull] = useState(true);
  const fullLocations = isLocations && locationsFull;
  const hideMap = (isDispatch && !dispatchMap && panelOpen) || (fullLocations && panelOpen);

  const sections = useMemo(
    () =>
      createNavigation(
        {
          units: units.length,
          activeTrips: activeTripsCount,
          insideSede: unitsInsideSede,
        },
        () => setKpisOpen(true),
      ),
    [units.length, activeTripsCount, unitsInsideSede],
  );

  return (
    <div className={`app-shell ${collapsed ? 'has-collapsed-sidebar' : ''}`}>
      {!isDesktop && <MobileNavigationBar panelOpen={panelOpen} onOpenMenu={() => setMobileOpen(true)}
        onTogglePanel={() => setPanelOpen(value => !value)} />}
      {/* Mobile scrim backdrop */}
      <button
        type="button"
        className={`app-sidebar-scrim ${mobileOpen ? 'is-visible' : ''}`}
        aria-label="Cerrar menú de navegación"
        tabIndex={-1}
        onClick={() => setMobileOpen(false)}
      />

      <AppSidebar
        sections={sections}
        warning={units.length > 0 ? (snapshot?.warning ?? error) : null}
        collapsed={isDesktop ? collapsed : false}
        isRefreshing={isRefreshing}
        error={error}
        panelOpen={panelOpen}
        onTogglePanel={() => setPanelOpen((current) => !current)}
        className={
          isDesktop
            ? undefined
            : `app-sidebar--mobile ${mobileOpen ? 'is-open' : ''}`
        }
        onToggleCollapse={
          isDesktop ? () => setCollapsed((value) => !value) : undefined
        }
        onClose={isDesktop ? undefined : () => setMobileOpen(false)}
        onNavigate={() => setMobileOpen(false)}
      />

      <main className="app-main">
      {isDesktop && isFleet && (
        <FleetOverview
          units={units}
          insideSede={unitsInsideSede}
          updatedAt={snapshot?.updatedAt ?? null}
          isRefreshing={isRefreshing}
          onRefresh={refresh}
          filter={fleetFilter}
          onFilterChange={(next) => { setFleetFilter(next); setPanelOpen(true); }}
        />
      )}
      <div className={`app-workspace ${panelOpen ? 'has-open-content-panel' : ''} ${hideMap ? 'is-map-hidden' : ''}`}>
        <aside
          className={`app-content-panel ${!panelOpen ? 'is-collapsed' : ''} ${
            // La bandeja de despacho necesita espacio para revisar cientos de pedidos
            isDispatch ? (dispatchMap ? 'app-content-panel--wide' : 'app-content-panel--full')
              : fullLocations ? 'app-content-panel--full' : ''
          }`}
          aria-label="Panel de información del módulo"
        >
          <Suspense fallback={<p className="panel-loading" role="status">Cargando pantalla…</p>}>
            <Outlet context={{ mapVisible: dispatchMap, toggleMap: () => setDispatchMap(value => !value),
              fleetFilter, setFleetFilter, setLocationsFull }} />
          </Suspense>
        </aside>

        {isDesktop && !hideMap && (
          <div className="app-panel-handle">
            <button
              type="button"
              aria-expanded={panelOpen}
              aria-label={panelOpen ? 'Ocultar panel' : 'Mostrar panel'}
              title={panelOpen ? 'Ocultar panel' : 'Mostrar panel'}
              onClick={() => setPanelOpen((current) => !current)}
            >
              <i className={`pi ${panelOpen ? 'pi-angle-left' : 'pi-angle-right'}`} aria-hidden="true" />
            </button>
          </div>
        )}

        <MonitoringMap />
      </div>
      </main>

      {/* Operational KPIs Dialog */}
      <KpisModal
        visible={kpisOpen}
        onHide={() => setKpisOpen(false)}
        snapshot={snapshot}
        unitsCount={units.length}
        activeTrips={activeTripsCount}
        insideSede={unitsInsideSede}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
      />
    </div>
  );
}
