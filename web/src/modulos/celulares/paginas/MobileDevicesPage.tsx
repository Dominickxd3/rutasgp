import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { IconField } from 'primereact/iconfield';
import { InputIcon } from 'primereact/inputicon';
import { InputText } from 'primereact/inputtext';
import { Message } from 'primereact/message';

import { DeviceIdentityPanel } from '../componentes/DeviceIdentityPanel';
import { GoogleAccountsList } from '../componentes/GoogleAccountsList';

import {
  assignMobileDevice,
  setMobileDeviceActive,
  fetchAssignableVehicles,
  fetchMobileDevices,
  type AssignableVehicle,
  type MobileDevice,
  type MobileLocationNotice,
} from '../servicios/mobile-devices.service';

const dateFormat = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});

const GPS_ALERT_MS = 10 * 60_000;
const DEVICE_REFRESH_MS = 30_000;

const locationLabels: Record<MobileLocationNotice['state'], string> = {
  UBICACION_ACTIVADA: 'Ubicación habilitada',
  UBICACION_DESACTIVADA: 'El celular reportó que la ubicación fue desactivada',
  PERMISO_UBICACION_FALTANTE: 'El celular reportó que falta el permiso de ubicación',
  APAGADO_REPORTADO: 'El celular reportó que se estaba apagando o reiniciando',
};

function formatNotice(notice: MobileLocationNotice): string {
  const plate = notice.plate ? ` · Camión ${notice.plate}` : '';
  return `${locationLabels[notice.state]}${plate} · ${formatDate(notice.observedAt)}`;
}

function hasStaleGps(device: MobileDevice, now: number): boolean {
  if (!device.active || !device.plate || device.lastGpsAt === undefined) return false;
  const reference = Date.parse(device.lastGpsAt ?? device.assignedAt ?? device.firstSeenAt);
  return Number.isFinite(reference) && now - reference >= GPS_ALERT_MS;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}

/** "hace 3 min", "hace 2 h", "hace 4 d". */
function formatAgo(value: string | null): string {
  if (!value) return '';
  const ms = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}

export function MobileDevicesPage() {
  const [devices, setDevices] = useState<MobileDevice[]>([]);
  const [showRetired, setShowRetired] = useState(false);
  const [vehicles, setVehicles] = useState<AssignableVehicle[]>([]);
  const [drafts, setDrafts] = useState<Record<string, number | null>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const [apkVersion, setApkVersion] = useState<{ code: number; name: string } | null>(null);
  const [view, setView] = useState<'devices' | 'google'>('devices');
  const [googlePending, setGooglePending] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deviceList, vehicleList] = await Promise.all([fetchMobileDevices(), fetchAssignableVehicles()]);
      setDevices(deviceList);
      setNow(Date.now());
      // Los vehículos CEL-xxxx son los propios celulares, no camiones asignables
      setVehicles(vehicleList.filter((vehicle) => vehicle.active && !vehicle.plate.startsWith('CEL-')));
      setDrafts({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la lista de celulares.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/rutas-gp-updates/latest.json', { cache: 'no-store', signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<unknown> : null)
      .then((manifest) => {
        if (!manifest || typeof manifest !== 'object') return;
        const { versionCode, versionName } = manifest as Record<string, unknown>;
        if (!controller.signal.aborted && typeof versionCode === 'number'
            && Number.isSafeInteger(versionCode) && versionCode > 0 && versionCode <= 2_147_483_647) {
          setApkVersion({ code: versionCode, name: typeof versionName === 'string' ? versionName : String(versionCode) });
        }
      }).catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let refreshing = false;
    const timer = window.setInterval(async () => {
      if (refreshing || savingId !== null) return;
      refreshing = true;
      try {
        const updated = await fetchMobileDevices();
        if (!cancelled) {
          setDevices(updated);
          setNow(Date.now());
          setError(null);
        }
      } catch {
        if (!cancelled) setError('No se pudo actualizar el estado GPS de los celulares.');
      } finally {
        refreshing = false;
      }
    }, DEVICE_REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [savingId]);

  const vehicleOptions = useMemo(
    () => [
      { label: 'Sin asignar', value: null },
      ...vehicles.map((vehicle) => ({ label: vehicle.plate, value: vehicle.id })),
    ],
    [vehicles],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const visible = devices.filter((device) => device.active !== showRetired);
    if (!term) return visible;
    return visible.filter((device) =>
      [device.deviceId, device.plate, device.model, device.lastUser,
        device.identity?.imei, device.identity?.imei2, device.identity?.serialNumber, ...(device.linkedAccounts ?? [])]
        .some((value) => value?.toLowerCase().includes(term)));
  }, [devices, search, showRetired]);

  const pendingCount = devices.filter((device) => device.active && !device.plate).length;
  const staleCount = devices.filter((device) => hasStaleGps(device, now)).length;

  const changeStatus = async (device: MobileDevice) => {
    if (device.active && !window.confirm('¿Retirar este celular y liberar su camión asignado?')) return;
    setSavingId(device.deviceId);
    setError(null);
    setNotice(null);
    try {
      const updated = await setMobileDeviceActive(device.deviceId, !device.active);
      setDevices((current) => current.map((item) => item.deviceId === updated.deviceId ? updated : item));
      setDrafts((current) => {
        const next = { ...current };
        delete next[device.deviceId];
        return next;
      });
      setNotice(updated.active ? 'Celular reactivado.' : 'Celular retirado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    } finally {
      setSavingId(null);
    }
  };

  /** Asigna el camión elegido; con `unassign` quita el camión del celular. */
  const save = async (device: MobileDevice, unassign = false) => {
    if (unassign && !window.confirm(`¿Quitar el camión ${device.plate} del celular ${device.deviceId}?`)) return;
    const vehicleId = unassign ? null : drafts[device.deviceId] ?? null;
    setSavingId(device.deviceId);
    setError(null);
    setNotice(null);
    try {
      const updated = await assignMobileDevice(device.deviceId, vehicleId);
      setDevices((current) => current.map((item) => (item.deviceId === updated.deviceId ? updated : item)));
      setDrafts((current) => {
        const next = { ...current };
        delete next[device.deviceId];
        return next;
      });
      setNotice(
        updated.plate
          ? `Asignado a ${updated.plate}. La app lo tomará cuando tenga señal.`
          : 'Se quitó el camión del celular.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la asignación.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="fleet-panel">
      <header className="fleet-panel__head">
        <div className="fleet-panel__title-row">
          <div>
            <h2 className="fleet-panel__title">Celulares GPS</h2>
            <p className="fleet-panel__subtitle">
              Asigna a cada celular el camión que lleva
            </p>
          </div>
          <Button
            icon="pi pi-refresh"
            rounded
            text
            severity="secondary"
            aria-label="Actualizar lista de celulares"
            className={`fleet-panel__refresh-btn ${loading ? 'is-spinning' : ''}`}
            onClick={() => void load()}
          />
        </div>

        <div className="fleet-panel__search-row">
          <IconField iconPosition="left" className="fleet-panel__search">
            <InputIcon className="pi pi-search" />
            <InputText
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por código, placa o usuario..."
              aria-label="Buscar celular"
            />
          </IconField>
        </div>

        <div className="fleet-panel__subbar">
          <span className="fleet-panel__units-count">
            {filtered.length} {filtered.length === 1 ? 'celular' : 'celulares'}
            {!showRetired && pendingCount > 0 && ` · ${pendingCount} sin asignar`}
          </span>
          <Button label={showRetired ? 'Ver activos' : 'Ver retirados'} text size="small"
            onClick={() => setShowRetired(!showRetired)} />
          {apkVersion && (
            <a href={`/rutas-gp-updates/RUTAS-GP-${apkVersion.code}.apk`} download>
              Descargar RUTAS GP {apkVersion.name}
            </a>
          )}
        </div>

        <div className="fleet-panel__subbar">
          <Button label="Celulares" size="small" text={view !== 'devices'}
            onClick={() => setView('devices')} />
          <Button label={`Cuentas Google${googlePending > 0 ? ` · ${googlePending} pendiente${googlePending === 1 ? '' : 's'}` : ''}`}
            icon="pi pi-google" size="small" text={view !== 'google'}
            severity={googlePending > 0 ? 'warning' : undefined}
            onClick={() => setView('google')} />
        </div>

        {error && <Message severity="error" text={error} className="device-panel__message" />}
        {notice && <Message severity="success" text={notice} className="device-panel__message" />}
        {!showRetired && staleCount > 0 && (
          <Message severity="warn" className="device-panel__message"
            text={`${staleCount} ${staleCount === 1 ? 'celular asignado' : 'celulares asignados'} sin una posición GPS reciente (10 min o más).`} />
        )}
      </header>

      <GoogleAccountsList
        hidden={view !== 'google'}
        onPendingChange={setGooglePending}
        onAssignTruck={(deviceId) => {
          setView('devices');
          setShowRetired(false);
          setSearch(deviceId);
          void load();
        }}
      />

      {view === 'devices' && <div className="fleet-panel__list" role="list">
        {loading && devices.length === 0 ? (
          <div className="fleet-panel__loading">
            <i className="pi pi-spin pi-spinner" aria-hidden="true" />
            <span>Cargando celulares...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="fleet-panel__empty">
            <i className="pi pi-mobile" aria-hidden="true" />
            <span>
              {showRetired && !devices.some((device) => !device.active)
                ? 'No hay celulares retirados.'
                : devices.length === 0
                ? 'Aún no se conecta ningún celular. Aparecerá aquí cuando inicie sesión en la app GPSCamiones.'
                : !showRetired && !devices.some((device) => device.active)
                ? 'No hay celulares activos.'
                : 'Ningún celular coincide con la búsqueda.'}
            </span>
          </div>
        ) : (
          filtered.map((device) => {
            const value = device.deviceId in drafts ? drafts[device.deviceId] : device.vehicleId;
            const changed = device.deviceId in drafts && drafts[device.deviceId] !== device.vehicleId;
            return (
              <article key={device.deviceId} role="listitem" className="device-card">
                <div className="device-card__top">
                  <span className="device-card__code" title={device.deviceId}>{device.deviceId}</span>
                  <span className={`device-card__badge ${device.plate ? 'is-assigned' : 'is-pending'}`}>
                    {device.active ? device.plate ?? 'Sin asignar' : 'Retirado'}
                  </span>
                </div>

                <div className="device-card__meta">
                  <span><i className="pi pi-mobile" aria-hidden="true" /> {device.model ?? 'Modelo desconocido'}</span>
                  <span><i className="pi pi-user" aria-hidden="true" /> {device.lastUser ?? 'sin usuario'}</span>
                  <span title={formatDate(device.lastSeenAt)}>
                    <i className="pi pi-clock" aria-hidden="true" /> {formatAgo(device.lastSeenAt) || formatDate(device.lastSeenAt)}
                  </span>
                </div>

                {device.locationState && device.locationState.state !== 'UBICACION_ACTIVADA' && (
                  <Message severity="warn" text={formatNotice(device.locationState)} />
                )}
                {device.locationState?.state === 'UBICACION_ACTIVADA' && device.lastLocationIncident && (
                  <span>Último aviso: {formatNotice(device.lastLocationIncident)}</span>
                )}
                {hasStaleGps(device, now) && (
                  <Message severity="warn" text={device.lastGpsAt
                    ? `Último GPS: ${formatDate(device.lastGpsAt)}`
                    : 'Aún no se ha recibido una posición GPS.'} />
                )}

                {device.active && <div className="device-card__assign">
                  <Dropdown
                    value={value}
                    options={vehicleOptions}
                    filter
                    placeholder="Elegir camión"
                    aria-label={`Camión del celular ${device.deviceId}`}
                    className="device-card__dropdown"
                    onChange={(event) =>
                      setDrafts((current) => ({ ...current, [device.deviceId]: event.value as number | null }))}
                  />
                  <Button
                    label={device.plate ? 'Cambiar' : 'Asignar'}
                    icon="pi pi-check"
                    size="small"
                    disabled={!changed}
                    loading={savingId === device.deviceId}
                    onClick={() => void save(device)}
                  />
                </div>}
                {device.active && device.plate && (
                  <Button
                    label={`Desasignar ${device.plate}`}
                    icon="pi pi-times"
                    size="small"
                    severity="danger"
                    text
                    className="device-card__unassign"
                    disabled={savingId === device.deviceId}
                    onClick={() => void save(device, true)}
                  />
                )}
                <DeviceIdentityPanel
                  device={device}
                  disabled={savingId !== null}
                  onSaved={(updated, message) => {
                    setDevices((current) => current.map((item) => item.deviceId === updated.deviceId ? updated : item));
                    setError(null);
                    setNotice(message);
                  }}
                  onReleased={(message) => { setError(null); setNotice(message); void load(); }}
                  onError={(message) => { setNotice(null); setError(message); }}
                />
                <Button label={device.active ? 'Retirar celular' : 'Reactivar celular'} text size="small"
                  severity={device.active ? 'danger' : 'secondary'}
                  disabled={savingId !== null}
                  onClick={() => void changeStatus(device)} />
              </article>
            );
          })
        )}
      </div>}
    </section>
  );
}
