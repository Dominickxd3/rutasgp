import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import { notify, type AlertTone } from '../../../compartido/alertas/alerts.store';
import { useAppState } from '../../../contexto/AppStateContext';
import { locateUnits, placeKind } from '../../flota/utilidades/unit-location.utils';
import { alertText, detectFleetAlerts, type FleetAlert, type FleetAlertKind, type FleetMemory } from '../utilidades/fleet-alerts';
import { prepararSonido } from '../servicios/sonido.service';
import { addNotifications, isQuiet, loadToday, notStored, openNotifications, ring, takeFresh } from './fleet-notifications.store';

export const alertStyle: Record<FleetAlertKind, { tone: AlertTone; icon: string }> = {
  salida: { tone: 'info', icon: 'pi-sign-out' },
  retorno: { tone: 'success', icon: 'pi-sign-in' },
  'sin-senal': { tone: 'error', icon: 'pi-wifi' },
  senal: { tone: 'success', icon: 'pi-wifi' },
  'celular-salida': { tone: 'info', icon: 'pi-mobile' },
  'celular-ingreso': { tone: 'success', icon: 'pi-mobile' },
  'celular-sin-senal': { tone: 'error', icon: 'pi-mobile' },
  'celular-senal': { tone: 'success', icon: 'pi-mobile' },
  'celular-gps-apagado': { tone: 'error', icon: 'pi-map-marker' },
  'celular-sin-permiso': { tone: 'error', icon: 'pi-map-marker' },
  'celular-apagado': { tone: 'warning', icon: 'pi-power-off' },
  'celular-ubicacion': { tone: 'success', icon: 'pi-map-marker' },
  'celular-detenido': { tone: 'warning', icon: 'pi-clock' },
  'celular-bateria': { tone: 'warning', icon: 'pi-bolt' },
  'pedido-anulado': { tone: 'warning', icon: 'pi-ban' },
  'sin-orden': { tone: 'warning', icon: 'pi-file-edit' },
  'trasbordo-evidencia': { tone: 'warning', icon: 'pi-camera' },
  'trasbordo-pendiente': { tone: 'warning', icon: 'pi-arrow-right-arrow-left' },
  checklist: { tone: 'success', icon: 'pi-check-square' },
  'checklist-fallas': { tone: 'warning', icon: 'pi-exclamation-circle' },
  'checklist-riesgo': { tone: 'error', icon: 'pi-exclamation-triangle' },
};

const HISTORY_REFRESH_MS = 60_000;

/** Con más novedades a la vez (p. ej. al volver a la pestaña) se muestra un solo resumen. */
const MAX_SEPARATE = 3;

/** Abre el camión en Monitoreo en vivo. */
export function useShowUnit(): (unitId: string) => void {
  const { units, focusUnit } = useAppState();
  const navigate = useNavigate();
  const latest = useRef(units);
  latest.current = units;
  return useCallback((unitId: string) => {
    navigate('/monitoreo/flota');
    // Al entrar, la pantalla encuadra toda la flota: se enfoca el camión después
    window.setTimeout(() => {
      const unit = latest.current.find((item) => item.idUnidad === unitId);
      if (unit) focusUnit(unit, { popup: true });
    }, 400);
  }, [navigate, focusUnit]);
}

/** Abre el checklist del aviso en su pantalla. */
export function useShowChecklist(): (alert: Pick<FleetAlert, 'plate' | 'checklist'>) => void {
  const navigate = useNavigate();
  return useCallback(({ plate, checklist }) => {
    if (checklist) navigate(`/monitoreo/checklist?${new URLSearchParams({ id: checklist.id, placa: plate, fecha: checklist.date })}`);
  }, [navigate]);
}

/** Abre los pedidos anulados en Asignación de pedidos. */
export function useShowCancelled(): () => void {
  const navigate = useNavigate();
  return useCallback(() => navigate('/distribucion/asignacion', { state: { view: 'cancelled' } }), [navigate]);
}

/** Abre los camiones con pedidos, donde se crea la orden que falta. */
export function useShowLoads(): () => void {
  const navigate = useNavigate();
  return useCallback(() => navigate('/distribucion/asignacion', { state: { view: 'assigned' } }), [navigate]);
}

/** Abre los trasbordos, donde se suben las fotos o se registra el que falta. */
export function useShowTransfers(): () => void {
  const navigate = useNavigate();
  return useCallback(() => navigate('/distribucion/trasbordos'), [navigate]);
}

/** Abre la ficha del celular del aviso. */
export function useShowPhone(): (deviceId: string) => void {
  const navigate = useNavigate();
  return useCallback((deviceId) => navigate(`/monitoreo/celulares?${new URLSearchParams({ celular: deviceId })}`), [navigate]);
}

/** Vigila la flota y avisa salidas y retornos a sede, y pérdidas de señal. */
export function useFleetAlerts(): void {
  const { snapshot, geofences, plantGeofenceSync, error } = useAppState();
  const showUnit = useShowUnit();
  const showChecklist = useShowChecklist();
  const showCancelled = useShowCancelled();
  const showLoads = useShowLoads();
  const showTransfers = useShowTransfers();
  const showPhone = useShowPhone();
  const memory = useRef<FleetMemory>(new Map());
  const sedesKey = useRef('');

  useEffect(() => prepararSonido(), []);

  // Historial de hoy guardado en el servidor: incluye lo que pasó con la web cerrada
  useEffect(() => {
    const refresh = async () => {
      if (!(await loadToday())) return;
      const fresh = takeFresh();
      if (fresh.length) ring();
      if (!fresh.length || isQuiet()) return;
      if (fresh.length > MAX_SEPARATE) {
        notify({ tone: 'info', icon: 'pi-bell', title: `${fresh.length} novedades recibidas`,
          action: { label: 'Ver notificaciones', run: openNotifications } });
        return;
      }
      fresh.forEach((alert) => {
        const { title, text } = alertText(alert);
        notify({ ...alertStyle[alert.kind], title: `${title} · ${alert.plate}`, text,
          action: alert.phone ? { label: 'Ver celular', run: () => showPhone(alert.phone!.deviceId) }
            : alert.order ? { label: 'Ver anulados', run: showCancelled }
            : alert.load ? { label: 'Ver camiones', run: showLoads }
            : alert.transfer ? { label: 'Ver trasbordos', run: showTransfers }
              : alert.checklist ? { label: 'Ver inspección', run: () => showChecklist(alert) }
                : { label: 'Ver vehículo', run: () => showUnit(alert.unitId) } });
      });
    };
    void refresh();
    // También con la pestaña en segundo plano: el sonido sirve justo cuando nadie la está mirando
    const timer = window.setInterval(() => void refresh(), HISTORY_REFRESH_MS);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [showChecklist, showCancelled, showLoads, showPhone, showTransfers, showUnit]);

  useEffect(() => {
    // Con datos atrasados o sin las sedes cargadas no se puede afirmar nada
    if (!snapshot || snapshot.stale) return;
    const sedes = geofences.filter((record) => placeKind(record) === 'sede');
    if (sedes.length === 0 || plantGeofenceSync.status === 'loading') return;
    const key = JSON.stringify(sedes.map(({ geometry }) => geometry));
    // Si cambió la forma de una sede, se empieza de nuevo: el camión no se movió
    if (key !== sedesKey.current) { sedesKey.current = key; memory.current = new Map(); }

    const result = detectFleetAlerts(memory.current, snapshot.units, locateUnits(snapshot.units, sedes));
    memory.current = result.memory;
    const alerts = notStored(result.alerts);
    if (alerts.length === 0) return;
    addNotifications(alerts);
    ring();
    if (isQuiet()) return;
    if (alerts.length > MAX_SEPARATE) {
      notify({ tone: 'info', icon: 'pi-truck', title: `${alerts.length} novedades de camiones`,
        action: { label: 'Ver notificaciones', run: openNotifications } });
      return;
    }
    alerts.forEach((alert) => {
      const { title, text } = alertText(alert);
      notify({
        ...alertStyle[alert.kind], title: `${title} · ${alert.plate}`, text,
        action: { label: 'Ver vehículo', run: () => showUnit(alert.unitId) },
      });
    });
  }, [snapshot, geofences, plantGeofenceSync.status, showUnit]);

  // Aviso único cuando la web deja de recibir datos y cuando los recupera
  const failing = Boolean(error);
  const wasFailing = useRef(false);
  useEffect(() => {
    if (failing === wasFailing.current) return;
    wasFailing.current = failing;
    notify(failing
      ? { tone: 'warning', title: 'Se perdió la conexión', text: 'Las posiciones pueden estar atrasadas. Se reintenta solo.' }
      : { tone: 'success', title: 'Conexión recuperada', text: 'Las posiciones vuelven a estar al día.' });
  }, [failing]);
}
