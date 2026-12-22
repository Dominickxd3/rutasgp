import { useCallback, useEffect, useRef, useState } from 'react';

import { askConfirmation, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import {
  assignMobileDevice, fetchAssignableVehicles, fetchMobileDevices, releaseAccountLink, setMobileDeviceActive,
  setMobileDeviceIdentity, type AssignableVehicle, type MobileDevice, type MobileDeviceIdentity,
} from '../servicios/mobile-devices.service';

const REFRESH_MS = 30_000;

const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** Celulares registrados: carga, refresco cada 30 s y todas sus acciones. */
export function useMobileDevices() {
  const [devices, setDevices] = useState<MobileDevice[]>([]);
  const [vehicles, setVehicles] = useState<AssignableVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deviceList, vehicleList] = await Promise.all([fetchMobileDevices(), fetchAssignableVehicles()]);
      setDevices(deviceList);
      setNow(Date.now());
      // Los vehículos CEL-xxxx son los propios celulares, no camiones asignables
      setVehicles(vehicleList.filter((vehicle) => vehicle.active && !vehicle.plate.startsWith('CEL-')));
    } catch (err) {
      setError(messageOf(err, 'No se pudo cargar la lista de celulares.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useCambios(['celulares', 'accesos'], () => { if (!savingRef.current) void load(); });

  useEffect(() => {
    let cancelled = false;
    let refreshing = false;
    const timer = window.setInterval(async () => {
      if (refreshing || savingRef.current) return;
      refreshing = true;
      try {
        const updated = await fetchMobileDevices();
        // Si mientras tanto se guardó un cambio, esta lista ya es anterior
        if (!cancelled && !savingRef.current) { setDevices(updated); setError(null); }
      } catch {
        if (!cancelled) setError('No se pudo actualizar el estado de los celulares.');
      } finally {
        // El tiempo avanza aunque falle la consulta: los estados no se quedan congelados
        if (!cancelled) setNow(Date.now());
        refreshing = false;
      }
    }, REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  /** Ejecuta un cambio en el servidor; devuelve si se guardó. */
  const run = async (action: () => Promise<MobileDevice | void>, done: (device: MobileDevice | void) => void, fallback: string) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const updated = await action();
      if (updated) setDevices((current) => current.map((item) => (item.deviceId === updated.deviceId ? updated : item)));
      done(updated);
      return true;
    } catch (err) {
      notifyError(messageOf(err, fallback));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const assign = (device: MobileDevice, vehicleId: number) =>
    run(() => assignMobileDevice(device.deviceId, vehicleId),
      (updated) => notifySuccess(`Asignado a ${updated?.plate ?? 'su vehículo'}`, 'La app lo tomará cuando tenga señal.'),
      'No se pudo guardar la asignación.');

  const unassign = async (device: MobileDevice) => {
    if (!(await askConfirmation({ danger: true, title: `¿Quitar el vehículo ${device.plate}?`, confirmLabel: 'Sí, quitar',
      text: `El celular ${device.model ?? device.deviceId} quedará sin vehículo asignado.` }))) return false;
    return run(() => assignMobileDevice(device.deviceId, null),
      () => notifySuccess('Se quitó el vehículo del celular'), 'No se pudo quitar el vehículo.');
  };

  const changeActive = async (device: MobileDevice) => {
    if (device.active && !(await askConfirmation({ danger: true, title: '¿Retirar este celular?', confirmLabel: 'Sí, retirar',
      text: 'Deja de enviar su ubicación y se libera el vehículo que tiene asignado. Se puede reactivar.' }))) return false;
    return run(() => setMobileDeviceActive(device.deviceId, !device.active),
      (updated) => notifySuccess(updated?.active ? 'Celular reactivado' : 'Celular retirado'), 'No se pudo cambiar el estado.');
  };

  const saveIdentity = (device: MobileDevice, identity: MobileDeviceIdentity) =>
    run(() => setMobileDeviceIdentity(device.deviceId, identity),
      () => notifySuccess('Datos del celular guardados'), 'No se pudieron guardar los datos del celular.');

  const releaseAccount = async (account: string) => {
    if (!(await askConfirmation({ title: '¿Liberar esta cuenta?', confirmLabel: 'Sí, liberar',
      text: `${account} podrá entrar desde otro celular y quedará registrada en ese.` }))) return false;
    const released = await run(() => releaseAccountLink(account).then(() => undefined),
      () => notifySuccess(`${account} quedó libre`, 'Ya puede entrar desde otro celular.'), 'No se pudo liberar la cuenta.');
    if (released) void load();
    return released;
  };

  return { devices, vehicles, loading, error, now, saving, load, assign, unassign, changeActive, saveIdentity, releaseAccount };
}
