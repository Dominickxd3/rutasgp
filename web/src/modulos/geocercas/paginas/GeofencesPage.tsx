import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';

import { useAppState } from '../../../contexto/AppStateContext';
import { ImportLocationsDialog } from '../componentes/ImportLocationsDialog';
import { LocationDetail } from '../componentes/LocationDetail';
import { LocationEditor } from '../componentes/LocationEditor';
import { LocationsDirectory } from '../componentes/LocationsDirectory';
import { limaToday } from '../hooks/useLocationDetail';
import { deleteClientGeofence, saveClientGeofence } from '../servicios/client-geofences.service';
import type { GeofenceRecord } from '../tipos/geofence.types';
import type { LocationRow } from '../tipos/location.types';
import { downloadText } from '../utilidades/download';
import { outline } from '../utilidades/geofence-overlap';
import { locationsToCsv } from '../utilidades/locations-csv';
import { buildLocations } from '../utilidades/locations.utils';
import '../componentes/ubicaciones.scss';

type View = { mode: 'list' } | { mode: 'detail'; id: string } | { mode: 'edit'; id: string } | { mode: 'new' };
type LayoutContext = { setLocationsFull?: (full: boolean) => void } | undefined;

const SYNC_TEXT = {
  loading: 'Cargando ubicaciones del servidor…',
  saving: 'Guardando en el servidor…',
  saved: 'Los cambios de forma se guardan solos en el servidor.',
  error: '',
};

/** Ubicaciones y geocercas: directorio (ancho completo), ficha y editor junto al mapa. */
export function GeofencesPage() {
  const {
    geofences, units, placingShape, selectedGeofenceId, setSelectedGeofenceId, mapRef, clientGeofenceSync,
    handleStartGeofencePlacement, handleCancelPlacement, handleGeofenceAppearanceChange,
    handleGeofenceRadiusChange, handleRemoveGeofence,
  } = useAppState();
  const layout = useOutletContext<LayoutContext>();
  const [view, setView] = useState<View>({ mode: 'list' });
  const [showMap, setShowMap] = useState(false);
  const [date, setDate] = useState(limaToday);
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { directory, reload, status, error } = clientGeofenceSync;

  const rows = useMemo(() => buildLocations(geofences, directory, units), [geofences, directory, units]);
  const row = view.mode === 'detail' || view.mode === 'edit' ? rows.find((item) => item.id === view.id) ?? null : null;

  // El directorio usa todo el ancho; la ficha y el editor necesitan el mapa
  const setLocationsFull = layout?.setLocationsFull;
  useEffect(() => { setLocationsFull?.(view.mode === 'list' && !showMap); }, [setLocationsFull, view.mode, showMap]);
  useEffect(() => () => setLocationsFull?.(true), [setLocationsFull]);

  // Encuadrar la ubicación abierta (tras el cambio de ancho del panel)
  const focusedId = row?.id ?? null;
  useEffect(() => {
    if (!focusedId) return;
    const target = rows.find((item) => item.id === focusedId);
    if (!target) return;
    const timer = window.setTimeout(() => {
      mapRef.current?.resize();
      mapRef.current?.fitPoints?.(outline(target.geometry).map((point) => [point.longitude, point.latitude]));
    }, 260);
    return () => window.clearTimeout(timer);
    // Solo al abrir otra ubicación, no en cada arrastre de vértice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedId, mapRef]);

  // Nueva ubicación: al terminar de dibujar, la web selecciona la recién creada → abrir su ficha
  const idsBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (view.mode !== 'new') { idsBefore.current = null; return; }
    if (placingShape) { idsBefore.current ??= new Set(geofences.map((item) => item.id)); return; }
    if (idsBefore.current && selectedGeofenceId && !idsBefore.current.has(selectedGeofenceId)) {
      setView({ mode: 'detail', id: selectedGeofenceId });
      setNotice('Ubicación creada. Ajusta su forma arrastrando los vértices o el borde.');
    }
  }, [view.mode, placingShape, selectedGeofenceId, geofences]);

  const open = (target: LocationRow, mode: 'detail' | 'edit' = 'detail') => {
    setNotice(null);
    setActionError(null);
    // Solo las editables muestran los puntos para arrastrar en el mapa
    setSelectedGeofenceId(target.active && target.editable ? target.id : null);
    setView({ mode, id: target.id });
  };

  const toggleActive = async (target: LocationRow) => {
    setActionError(null);
    try {
      if (target.active) {
        const question = target.storage === 'servidor'
          ? `¿Desactivar «${target.name}»? Deja de verse en el mapa y en los celulares. No se borra: se puede volver a activar.`
          : `¿Quitar «${target.name}»? Solo existe en este navegador, así que no se podrá recuperar.`;
        if (!window.confirm(question)) return;
        if (target.storage === 'servidor') await deleteClientGeofence(target.id);
        handleRemoveGeofence(target.id);
        setNotice(target.storage === 'servidor' ? `«${target.name}» quedó desactivada.` : `«${target.name}» se quitó de este navegador.`);
      } else {
        const record: GeofenceRecord = { id: target.id, name: target.name, geometry: target.geometry, color: target.color,
          purpose: target.kind === 'zona' ? 'zona' : 'cliente', clienteId: target.clienteId };
        await saveClientGeofence(record);
        setNotice(`«${target.name}» volvió a estar activa.`);
      }
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  };

  const exportRows = (visible: LocationRow[]) =>
    downloadText(`ubicaciones_${limaToday()}.csv`, locationsToCsv(visible));

  const banner = (notice || actionError) && (
    <p className={actionError ? 'ubicaciones__error' : 'ubicaciones__notice'} role={actionError ? 'alert' : 'status'}>
      {actionError ?? notice}
    </p>
  );

  let content;
  if (view.mode === 'new' || (view.mode === 'edit' && row)) {
    content = (
      <LocationEditor key={row?.id ?? 'nueva'} row={view.mode === 'edit' ? row : null} rows={rows} placing={placingShape}
        zonesOnServer={directory?.zones ?? false}
        syncText={status === 'error' ? error ?? '' : SYNC_TEXT[status]}
        onStart={handleStartGeofencePlacement} onCancelPlacement={handleCancelPlacement}
        onSave={(appearance) => handleGeofenceAppearanceChange(appearance)}
        onRadiusChange={(radius) => handleGeofenceRadiusChange(radius)}
        onBack={() => setView(row ? { mode: 'detail', id: row.id } : { mode: 'list' })} />
    );
  } else if (view.mode === 'detail' && row) {
    content = (
      <LocationDetail row={row} rows={rows} date={date} onDateChange={setDate}
        onBack={() => setView({ mode: 'list' })} onEdit={() => open(row, 'edit')}
        onToggleActive={() => void toggleActive(row)} />
    );
  } else {
    content = (
      <LocationsDirectory rows={rows} totalUnits={units.filter((unit) => !unit.placa.startsWith('CEL-')).length}
        loading={status === 'loading'} error={status === 'error' ? error : null}
        mapVisible={showMap} onToggleMap={() => setShowMap((value) => !value)}
        onOpen={(target) => open(target)} onEdit={(target) => open(target, 'edit')}
        onToggleActive={(target) => void toggleActive(target)}
        onNew={() => { setNotice(null); setView({ mode: 'new' }); }}
        onImport={() => setImportOpen(true)} onExport={exportRows} />
    );
  }

  return (
    <div className="ubicaciones-page">
      {banner}
      {content}
      <ImportLocationsDialog visible={importOpen} zonesOnServer={directory?.zones ?? false}
        onHide={() => setImportOpen(false)}
        onImported={(created) => { setNotice(`Se importaron ${created} ${created === 1 ? 'ubicación' : 'ubicaciones'}.`); reload(); }} />
    </div>
  );
}
