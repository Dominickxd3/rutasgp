import { lazy, useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';

import { AlertsHost } from './compartido/alertas/AlertsHost';
import { PantallaReconexion } from './compartido/conexion/PantallaReconexion';
import { AppStateProvider, useAppState } from './contexto/AppStateContext';
import { LoadingScreen } from './modulos/acceso/componentes/LoadingScreen';
import { LocationPrompt } from './modulos/acceso/componentes/LocationPrompt';
import { SessionProvider, useSession } from './modulos/acceso/contexto/SessionContext';
import { LoginPage } from './modulos/acceso/paginas/LoginPage';
import { firstName } from './modulos/acceso/utilidades/person-name';
import { AppLayout } from './plantilla/AppLayout';

// Cada pantalla se descarga al abrirla, no todas al entrar.
const FleetPage = lazy(() => import('./modulos/flota/paginas/FleetPage').then((page) => ({ default: page.FleetPage })));
const TripsPage = lazy(() => import('./modulos/recorridos/paginas/TripsPage').then((page) => ({ default: page.TripsPage })));
const GeofencesPage = lazy(() => import('./modulos/geocercas/paginas/GeofencesPage').then((page) => ({ default: page.GeofencesPage })));
const OrderAssignmentPage = lazy(() => import('./modulos/asignacionPedidos/paginas/OrderAssignmentPage').then((page) => ({ default: page.OrderAssignmentPage })));
const DispatchPage = lazy(() => import('./modulos/asignacionPedidos/paginas/DispatchPage').then((page) => ({ default: page.DispatchPage })));
const DeliveriesPage = lazy(() => import('./modulos/asignacionPedidos/paginas/DeliveriesPage').then((page) => ({ default: page.DeliveriesPage })));
const TransfersPage = lazy(() => import('./modulos/asignacionPedidos/paginas/TransfersPage').then((page) => ({ default: page.TransfersPage })));
const AccessPage = lazy(() => import('./modulos/accesosApp/paginas/AccessPage').then((page) => ({ default: page.AccessPage })));
const MapUsagePage = lazy(() => import('./modulos/consumoMapas/paginas/MapUsagePage').then((page) => ({ default: page.MapUsagePage })));
const ChecklistPage = lazy(() => import('./modulos/checklist/paginas/ChecklistPage').then((page) => ({ default: page.ChecklistPage })));
const MobileDevicesPage = lazy(() => import('./modulos/celulares/paginas/MobileDevicesPage').then((page) => ({ default: page.MobileDevicesPage })));

/** Tope de la pantalla de carga: si el GPS tarda más, la web ya muestra sus propios avisos. */
const MAX_LOADING_MS = 10_000;

/** Avisa cuando la flota ya respondió (con datos o con error). */
function FirstLoadSignal({ onReady }: { onReady: () => void }) {
  const { hasLoaded, error } = useAppState();
  const ready = hasLoaded || Boolean(error);
  useEffect(() => {
    const timer = window.setTimeout(onReady, ready ? 0 : MAX_LOADING_MS);
    return () => window.clearTimeout(timer);
  }, [ready, onReady]);
  return null;
}

/** Sin sesión solo existe la pantalla de ingreso; nada de la aplicación se monta ni consulta datos. */
function SessionGate() {
  const { user } = useSession();
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  useEffect(() => { if (!user) setReady(false); }, [user]);

  return (
    <>
      {user === null && <LoginPage />}
      {user && <AppRoutes onReady={markReady} />}
      <LoadingScreen visible={user === undefined || (Boolean(user) && !ready)} name={user ? firstName(user.fullName) : ''} />
    </>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <SessionGate />
      <LocationPrompt />
      <AlertsHost />
      <PantallaReconexion />
    </SessionProvider>
  );
}

/** El servidor también lo impide; aquí se evita una pantalla llena de errores. */
function AdminOnly({ children }: { children: ReactNode }) {
  return useSession().user?.canEdit ? children : <Navigate to="/monitoreo/flota" replace />;
}

function AppRoutes({ onReady }: { onReady: () => void }) {
  return (
    <BrowserRouter>
      <AppStateProvider>
        <FirstLoadSignal onReady={onReady} />
        <Routes>
          <Route element={<AppLayout />}>
            <Route
              index
              element={<Navigate to="/monitoreo/flota" replace />}
            />
            <Route path="monitoreo">
              <Route
                index
                element={<Navigate to="/monitoreo/flota" replace />}
              />
              <Route path="flota" element={<FleetPage />} />
              <Route path="recorridos" element={<TripsPage />} />
              {/* Historial está integrado en Rutas y recorridos: los enlaces antiguos llevan ahí */}
              <Route path="historial" element={<Navigate to="/monitoreo/recorridos" replace />} />
              <Route path="geocercas" element={<GeofencesPage />} />
              <Route path="celulares" element={<MobileDevicesPage />} />
              <Route path="accesos" element={<AdminOnly><AccessPage /></AdminOnly>} />
              <Route path="mapas" element={<AdminOnly><MapUsagePage /></AdminOnly>} />
              <Route path="checklist" element={<AdminOnly><ChecklistPage /></AdminOnly>} />
            </Route>
            <Route path="distribucion">
              <Route
                index
                element={<Navigate to="/distribucion/asignacion" replace />}
              />
              <Route path="pedidos" element={<Navigate to="/distribucion/asignacion" replace />} />
              <Route
                path="asignacion"
                element={<OrderAssignmentPage />}
              />
              <Route path="despacho" element={<DispatchPage />} />
              <Route path="trasbordos" element={<TransfersPage />} />
              <Route path="entregas" element={<AdminOnly><DeliveriesPage /></AdminOnly>} />
            </Route>
            <Route
              path="*"
              element={<Navigate to="/monitoreo/flota" replace />}
            />
          </Route>
        </Routes>
      </AppStateProvider>
    </BrowserRouter>
  );
}
