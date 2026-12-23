import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import { notify, type AlertTone } from '../../../compartido/alertas/alerts.store';
import { useAppState } from '../../../contexto/AppStateContext';
import { locateUnits, placeKind } from '../../flota/utilidades/unit-location.utils';
import { alertText, detectFleetAlerts, type FleetAlert, type FleetAlertKind, type FleetMemory } from '../utilidades/fleet-alerts';
import { prepararSonido } from '../servicios/sonido.service';
import { addNotifications, isQuiet, loadToday, openNotifications, ring, storedReceived } from './fleet-notifications.store';

export const alertStyle: Record<FleetAlertKind, { tone: AlertTone; icon: string }> = {
  salida: { tone: 'info', icon: 'pi-sign-out' },
  retorno: { tone: 'success', icon: 'pi-sign-in' },
  'sin-senal': { tone: 'error', icon: 'pi-wifi' },
  senal: { tone: 'success', icon: 'pi-wifi' },
  'pedido-anulado': { tone: 'warning', icon: 'pi-ban' },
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

/** Vigila la flota y avisa salidas y retornos a sede, y pérdidas de señal. */
export function useFleetAlerts(): void {
  const { snapshot, geofences, plantGeofenceSync, error } = useAppState();
  const showUnit = useShowUnit();
  const showChecklist = useShowChecklist();
  const showCancelled = useShowCancelled();
  const seenReceived = useRef<Set<string> | null>(null);
  const memory = useRef<FleetMemory>(new Map());
  const sedesKey = useRef('');

  useEffect(() => prepararSonido(), []);

  // Historial de hoy guardado en el servidor: incluye lo que pasó con la web cerrada
  useEffect(() => {
    const refresh = async () => {
      if (!(await loadToday())) return;
      const received = storedReceived() ?? [];
      const known = seenReceived.current;
      seenReceived.current = new Set([...(known ?? []), ...received.map(({ id }) => id)]);
      // La primera lectura solo se memoriza: al abrir la web no se avisa de lo que ya había llegado
      const fresh = known ? received.filter(({ id }) => !known.has(id)) : [];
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
          action: alert.order ? { label: 'Ver anulados', run: showCancelled } : { label: 'Ver inspección', run: () => showChecklist(alert) } });
      });
    };
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, HISTORY_REFRESH_MS);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [showChecklist, showCancelled]);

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
    const { alerts } = result;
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
