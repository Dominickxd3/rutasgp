import { useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';

import { useAppState } from '../../../contexto/AppStateContext';
import { DeviceDetail } from '../componentes/DeviceDetail';
import { DeviceDialogs, type DeviceDialog } from '../componentes/DeviceDialogs';
import type { DeviceAction } from '../componentes/DeviceMenu';
import { DevicesDirectory } from '../componentes/DevicesDirectory';
import { GoogleAccountsList } from '../componentes/GoogleAccountsList';
import { focusedDevice } from '../hooks/focusedDevice.store';
import { useApkVersion } from '../hooks/useApkVersion';
import { useMobileDevices } from '../hooks/useMobileDevices';
import type { MobileDevice } from '../servicios/mobile-devices.service';
import type { DeviceFilters } from '../utilidades/device-status';
import '../componentes/celulares.scss';

interface LayoutContext {
  /** La tabla usa todo el ancho; el mapa sigue montado, solo se oculta. */
  setDevicesFull: (full: boolean) => void;
  /** En pantallas pequeñas el panel tapa el mapa: esto lo descubre. */
  revealMap: () => void;
}

const FOCUS_ZOOM = 16;
/** Espera a que el panel termine de cambiar de ancho antes de encuadrar. */
const PANEL_MS = 260;

export function MobileDevicesPage() {
  const { mapRef } = useAppState();
  const layout = useOutletContext<LayoutContext | undefined>();
  const api = useMobileDevices();
  const { devices, now, saving, loading } = api;
  const apk = useApkVersion();
  // El celular abierto queda en la dirección (?celular=id): sobrevive a una recarga
  const [params, setParams] = useSearchParams();
  const openId = params.get('celular');
  const [view, setView] = useState<'devices' | 'google'>('devices');
  const [googlePending, setGooglePending] = useState(0);
  const [table, setTable] = useState(false);
  const [filters, setFilters] = useState<DeviceFilters>({
    scope: 'todos', query: '', condition: 'todas', sort: 'prioridad', retired: false,
  });
  const [dialog, setDialog] = useState<{ type: DeviceDialog; deviceId: string } | null>(null);

  const device = view === 'devices' && openId ? devices.find((item) => item.deviceId === openId) ?? null : null;
  const dialogDevice = dialog ? devices.find((item) => item.deviceId === dialog.deviceId) ?? null : null;

  const open = (deviceId: string | null) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (deviceId) next.set('celular', deviceId); else next.delete('celular');
    return next;
  }, { replace: true });

  const setDevicesFull = layout?.setDevicesFull;
  const full = table && view === 'devices' && !device;
  useEffect(() => { setDevicesFull?.(full); }, [setDevicesFull, full]);
  useEffect(() => () => setDevicesFull?.(false), [setDevicesFull]);

  // El mapa dibuja la última posición del celular abierto
  useEffect(() => { focusedDevice.set(device, now); }, [device, now]);
  useEffect(() => () => focusedDevice.set(null), []);

  const center = (target: MobileDevice | null) => {
    const position = target?.lastPosition;
    if (!position) return;
    mapRef.current?.resize();
    mapRef.current?.fitPoints?.([[position.longitude, position.latitude]], FOCUS_ZOOM);
  };
  // Se centra al abrirlo, no en cada refresco: el usuario puede mover el mapa
  const focusedId = device?.deviceId ?? null;
  useEffect(() => {
    if (!focusedId) return;
    const timer = window.setTimeout(() => center(device), PANEL_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedId]);

  const act = (action: DeviceAction, target: MobileDevice) => {
    if (action === 'unassign') void api.unassign(target);
    else if (action === 'active') void api.changeActive(target);
    else setDialog({ type: action, deviceId: target.deviceId });
  };

  return (
    <div className="celulares-page">
      {device ? (
        <DeviceDetail key={device.deviceId} device={device} now={now} saving={saving} latestApk={apk} onBack={() => open(null)}
          onAction={act} onLocate={() => { layout?.revealMap(); window.setTimeout(() => center(device), PANEL_MS); }} />
      ) : (
        <section className="celulares" aria-labelledby="celulares-titulo">
          <header className="celulares__head">
            <div>
              <h2 id="celulares-titulo">Celulares GPS</h2>
              <p>Dispositivos que acompañan a la flota</p>
            </div>
            <div className="celulares__head-tools">
              {apk && (
                <a className="celulares__icon-button" href={`/rutas-gp-updates/RUTAS-GP-${apk.code}.apk`} download
                  aria-label={`Descargar la aplicación RUTAS GP ${apk.name}`} title={`Descargar RUTAS GP ${apk.name}`}>
                  <i className="pi pi-download" aria-hidden="true" />
                </a>
              )}
              <button type="button" className="celulares__icon-button" aria-label="Actualizar" title="Actualizar"
                disabled={loading} onClick={() => void api.load()}>
                <i className={`pi pi-refresh ${loading ? 'pi-spin' : ''}`} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="celulares__tabs" role="tablist" aria-label="Celulares y cuentas">
            <button type="button" role="tab" aria-selected={view === 'devices'} onClick={() => setView('devices')}>Dispositivos</button>
            <button type="button" role="tab" aria-selected={view === 'google'} onClick={() => setView('google')}>
              Cuentas Google
              {googlePending > 0 && (
                <span className="celulares__pending">{googlePending}<span className="celulares__sr"> pendientes</span></span>
              )}
            </button>
          </div>

          {view === 'devices' && (openId && loading && !devices.length
            ? <p className="celulares__empty" role="status">Cargando el celular…</p>
            : <DevicesDirectory devices={devices} now={now} loading={loading} saving={saving} error={api.error} table={table}
                filters={filters} onFiltersChange={(change) => setFilters((current) => ({ ...current, ...change }))}
                onTableChange={setTable} onOpen={(target) => open(target.deviceId)} onAction={act} />)}
        </section>
      )}

      {/* Siempre montada: así se conoce cuántas solicitudes hay pendientes */}
      <GoogleAccountsList hidden={view !== 'google'} onPendingChange={setGooglePending}
        onAssignTruck={(deviceId) => {
          setView('devices');
          open(deviceId);
          setDialog({ type: 'vehicle', deviceId });
          void api.load();
        }} />

      {dialog && dialogDevice && (
        <DeviceDialogs key={`${dialog.type}-${dialog.deviceId}`} dialog={dialog.type} device={dialogDevice} devices={devices}
          vehicles={api.vehicles} saving={saving} onClose={() => setDialog(null)} onAssign={api.assign}
          onSaveIdentity={api.saveIdentity} onReleaseAccount={api.releaseAccount}
          onOpenAccounts={() => { setDialog(null); open(null); setView('google'); }} />
      )}
    </div>
  );
}
