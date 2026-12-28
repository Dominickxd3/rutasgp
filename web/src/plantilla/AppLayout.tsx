import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AppSidebar } from './componentes/AppSidebar';
import { useAppState } from '../contexto/AppStateContext';
import { MonitoringMap } from '../modulos/monitoreo/componentes/MonitoringMap';
import { createNavigation } from './configuracion/navigation.config';
import { useSidebarLayout } from './hooks/useSidebarLayout';
import { NotificationsPanel } from '../modulos/notificaciones/componentes/NotificationsPanel';
import { closeNotifications } from '../modulos/notificaciones/hooks/fleet-notifications.store';
import { useFleetAlerts } from '../modulos/notificaciones/hooks/useFleetAlerts';
import { useSession } from '../modulos/acceso/contexto/SessionContext';
import { useCambios, useConexionEnVivo } from '../compartido/tiempoReal/useCambios';
import { loadAccounts, pendingAccess, useAccessAccounts, useAccessPolling } from '../modulos/accesosApp/hooks/access-accounts.store';
import { MobileNavigationBar } from './componentes/MobileNavigationBar';
import { FleetOverview } from '../modulos/flota/componentes/FleetOverview';
import type { FleetFilter } from '../modulos/flota/tipos/fleet.types';
import type { LocationMapRequest, LocationsMapBridge, PlacePin } from '../modulos/geocercas/tipos/locations-map.types';
import type { LocationCategoryFilter } from '../modulos/geocercas/utilidades/locations.utils';

export function AppLayout() {
  const location = useLocation();
  useFleetAlerts();
  useConexionEnVivo();
  const isAdmin = Boolean(useSession().user?.canEdit);
  useAccessPolling(isAdmin);
  useCambios(['accesos'], () => { if (isAdmin) void loadAccounts(); });
  const accessCount = pendingAccess(useAccessAccounts().accounts);
  const {
    snapshot,
    units,
    error,
    isRefreshing,
    refresh,
    activeTripsCount,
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
  const [fleetFilter, setFleetFilter] = useState<FleetFilter>('all');
  const isFleet = location.pathname.startsWith('/monitoreo/flota');
  // La bandeja de despacho ocupa todo el espacio; el mapa se abre solo cuando se pide
  const isDispatch = location.pathname.startsWith('/distribucion/asignacion');
  const [dispatchMap, setDispatchMap] = useState(false);
  // Ubicaciones: el directorio ocupa todo el ancho; la ficha y el editor van junto al mapa
  const isLocations = location.pathname.startsWith('/monitoreo/geocercas');
  const [locationsFull, setLocationsFull] = useState(true);
  // Ubicación abierta en la ficha: su nombre se resalta en el mapa
  const [focusedLocationId, setFocusedLocationId] = useState<string | null>(null);
  // Filtro de clasificación (tabla y leyenda del mapa) y toques en el mapa (marcador, Estilos del mapa)
  const [locationCategory, setLocationCategory] = useState<LocationCategoryFilter>('todas');
  const [locationRequest, setLocationRequest] = useState<LocationMapRequest | null>(null);
  const sendLocationRequest = useCallback((request: { kind: 'open'; id: string } | { kind: 'styles' }) => {
    setLocationRequest({ ...request, at: Date.now() });
  }, []);
  const clearLocationRequest = useCallback(() => setLocationRequest(null), []);
  const [place, setPlace] = useState<PlacePin | null>(null);
  const locationsBridge = useMemo<LocationsMapBridge>(() => ({
    category: locationCategory, setCategory: setLocationCategory,
    request: locationRequest, send: sendLocationRequest, clear: clearLocationRequest,
    place, setPlace,
  }), [place, locationCategory, locationRequest, sendLocationRequest, clearLocationRequest]);
  // Celulares GPS: la tabla completa usa todo el ancho; la lista y la ficha van junto al mapa
  const [devicesFull, setDevicesFull] = useState(false);
  const fullPanel = location.pathname.startsWith('/distribucion/despacho') || location.pathname.startsWith('/distribucion/entregas') || location.pathname.startsWith('/distribucion/trasbordos') || location.pathname.startsWith('/monitoreo/accesos') || location.pathname.startsWith('/monitoreo/checklist') || location.pathname.startsWith('/monitoreo/mapas') || (isLocations && locationsFull) || (location.pathname.startsWith('/monitoreo/celulares') && devicesFull);
  const revealMap = useCallback(() => { if (!isDesktop) setPanelOpen(false); }, [isDesktop]);
  const hideMap = (isDispatch && !dispatchMap && panelOpen) || (fullPanel && panelOpen);

  const sections = useMemo(
    () =>
      createNavigation(
        {
          units: units.length,
          activeTrips: activeTripsCount,
          pendingAccess: accessCount,
        },
        isAdmin,
      ),
    [units.length, activeTripsCount, accessCount, isAdmin],
  );

  return (
    <div className={`app-shell ${collapsed ? 'has-collapsed-sidebar' : ''}`}>
      {!isDesktop && <MobileNavigationBar panelOpen={panelOpen} onOpenMenu={() => setMobileOpen(true)}
        onTogglePanel={() => { closeNotifications(); setPanelOpen(value => !value); }} />}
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
        onNavigate={() => {
          setMobileOpen(false);
          if (isDesktop) return;
          // En celular los avisos tapan toda la pantalla: se cierran y se ve la opción tocada
          closeNotifications();
          setPanelOpen(true);
        }}
      />

      <main className="app-main">
      {isDesktop && isFleet && (
        <FleetOverview
          units={units}
          updatedAt={snapshot?.updatedAt ?? null}
          stale={snapshot?.stale ?? false}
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
              : fullPanel ? 'app-content-panel--full' : ''
          }`}
          aria-label="Panel de información del módulo"
        >
          <Suspense fallback={<p className="panel-loading" role="status">Cargando pantalla…</p>}>
            <Outlet context={{ mapVisible: dispatchMap, toggleMap: () => setDispatchMap(value => !value),
              fleetFilter, setFleetFilter, setLocationsFull, setFocusedLocationId, locationsBridge,
              setDevicesFull, revealMap }} />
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

        <MonitoringMap focusedLocationId={isLocations ? focusedLocationId : null}
          locationsBridge={isLocations ? locationsBridge : null} />
      </div>
      </main>
      <NotificationsPanel />
    </div>
  );
}
