import { lazy } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';

import { AppStateProvider } from './contexto/AppStateContext';
import { AppLayout } from './plantilla/AppLayout';

// Cada pantalla se descarga al abrirla, no todas al entrar.
const FleetPage = lazy(() => import('./modulos/flota/paginas/FleetPage').then((page) => ({ default: page.FleetPage })));
const TripsPage = lazy(() => import('./modulos/recorridos/paginas/TripsPage').then((page) => ({ default: page.TripsPage })));
const HistoryPage = lazy(() => import('./modulos/historial/paginas/HistoryPage').then((page) => ({ default: page.HistoryPage })));
const GeofencesPage = lazy(() => import('./modulos/geocercas/paginas/GeofencesPage').then((page) => ({ default: page.GeofencesPage })));
const OrdersPage = lazy(() => import('./modulos/pedidos/paginas/OrdersPage').then((page) => ({ default: page.OrdersPage })));
const OrderAssignmentPage = lazy(() => import('./modulos/asignacionPedidos/paginas/OrderAssignmentPage').then((page) => ({ default: page.OrderAssignmentPage })));
const MobileDevicesPage = lazy(() => import('./modulos/celulares/paginas/MobileDevicesPage').then((page) => ({ default: page.MobileDevicesPage })));

export default function App() {
  return (
    <BrowserRouter>
      <AppStateProvider>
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
              <Route path="historial" element={<HistoryPage />} />
              <Route path="geocercas" element={<GeofencesPage />} />
              <Route path="celulares" element={<MobileDevicesPage />} />
            </Route>
            <Route path="distribucion">
              <Route
                index
                element={<Navigate to="/distribucion/pedidos" replace />}
              />
              <Route path="pedidos" element={<OrdersPage />} />
              <Route
                path="asignacion"
                element={<OrderAssignmentPage />}
              />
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
