import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';

import { askConfirmation, notify, notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { useAppState } from '../../../contexto/AppStateContext';
import { ImportLocationsDialog } from '../componentes/ImportLocationsDialog';
import { LocationDetail } from '../componentes/LocationDetail';
import { LocationEditor } from '../componentes/LocationEditor';
import { resetPin } from '../utilidades/place-pin';
import { PLACE_ZOOM } from '../componentes/PlaceBar';
import { LocationsDirectory } from '../componentes/LocationsDirectory';
import { MapStylesPanel } from '../componentes/MapStylesPanel';
import { limaToday } from '../hooks/useLocationDetail';
import { saveClientGeofence } from '../servicios/client-geofences.service';
import { setPlantGeofenceActive } from '../servicios/plant-geofences.service';
import type { GeofenceRecord } from '../tipos/geofence.types';
import type { LocationRow } from '../tipos/location.types';
import type { LocationsMapBridge } from '../tipos/locations-map.types';
import { downloadText } from '../utilidades/download';
import { outline } from '../utilidades/geofence-overlap';
import { locationsToCsv } from '../utilidades/locations-csv';
import { buildLocations, categoryCounts } from '../utilidades/locations.utils';
import '../componentes/ubicaciones.scss';

type View = { mode: 'list' } | { mode: 'detail'; id: string; history?: boolean } | { mode: 'edit'; id: string } | { mode: 'new' }
  | { mode: 'styles' };
type LayoutContext = {
  setLocationsFull?: (full: boolean) => void;
  setFocusedLocationId?: (id: string | null) => void;
  locationsBridge?: LocationsMapBridge;
  /** En el celular, cierra el panel para ver el mapa. */
  revealMap?: () => void;
} | undefined;

const SYNC_TEXT = {
  loading: 'Cargando ubicaciones…',
  saving: 'Guardando…',
  saved: '',
  error: '',
};

/** Ubicaciones y geocercas: directorio (ancho completo), ficha y editor junto al mapa. */
export function GeofencesPage() {
  const {
    geofences, units, placingShape, selectedGeofenceId, setSelectedGeofenceId, mapRef, clientGeofenceSync, plantGeofenceSync,
    mapStyles, geofenceDraft,
    handleStartGeofencePlacement, handleCancelPlacement, handleGeofenceAppearanceChange,
    geofenceMode, handleGeofenceModeChange, handleGeofenceRadiusChange, handleRemoveGeofence, handlePickPoint,
  } = useAppState();
  const layout = useOutletContext<LayoutContext>();
  // La ubicación abierta queda en la dirección (?ubicacion=id): sobrevive a una recarga de la página
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>(() => {
    const id = params.get('ubicacion');
    return id ? { mode: 'detail', id } : { mode: 'list' };
  });
  const [showMap, setShowMap] = useState(false);
  const [date, setDate] = useState(limaToday);
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** Ubicación cuyo «Guardar cambios» se está enviando al servidor. */
  const [savingName, setSavingName] = useState<string | null>(null);
  const { directory, reload, remove, status, error } = clientGeofenceSync;

  const plants = plantGeofenceSync.plants;
  const rows = useMemo(() => buildLocations(geofences, directory, units, plants, mapStyles.styles),
    [geofences, directory, units, plants, mapStyles.styles]);
  const bridge = layout?.locationsBridge;
  const row = view.mode === 'detail' || view.mode === 'edit' ? rows.find((item) => item.id === view.id) ?? null : null;
  const openViewId = view.mode === 'detail' || view.mode === 'edit' ? view.id : null;
  useEffect(() => {
    if ((params.get('ubicacion') ?? null) === openViewId) return;
    const next = new URLSearchParams(params);
    if (openViewId) next.set('ubicacion', openViewId); else next.delete('ubicacion');
    setParams(next, { replace: true });
  }, [openViewId, params, setParams]);
  // Los datos aún cargan (o se están recargando): la ficha espera en vez de cerrarse
  const dataReady = status !== 'loading' && plantGeofenceSync.status !== 'loading';

  // El directorio usa todo el ancho; la ficha y el editor necesitan el mapa
  const setLocationsFull = layout?.setLocationsFull;
  useEffect(() => { setLocationsFull?.(view.mode === 'list' && !showMap); }, [setLocationsFull, view.mode, showMap]);
  useEffect(() => () => setLocationsFull?.(true), [setLocationsFull]);

  // La ubicación abierta (ficha o editor) se resalta en el mapa
  const setFocusedLocationId = layout?.setFocusedLocationId;
  const openId = view.mode === 'detail' || view.mode === 'edit' ? view.id : null;
  useEffect(() => { setFocusedLocationId?.(openId); }, [setFocusedLocationId, openId]);
  useEffect(() => () => setFocusedLocationId?.(null), [setFocusedLocationId]);

  // Al salir de la pantalla con una edición sin guardar, la geocerca vuelve a como estaba
  const discardDraft = geofenceDraft.discard;
  useEffect(() => () => { discardDraft(); setSelectedGeofenceId(null); }, [discardDraft, setSelectedGeofenceId]);

  // Encuadrar la ubicación abierta (tras el cambio de ancho del panel)
  const focusedId = row?.id ?? null;
  const editing = view.mode === 'edit';
  useEffect(() => {
    if (!focusedId) return;
    const target = rows.find((item) => item.id === focusedId);
    if (!target) return;
    const timer = window.setTimeout(() => {
      mapRef.current?.resize();
      // Al editar se acerca más: los vértices quedan separados y fáciles de tomar
      mapRef.current?.fitPoints?.(outline(target.geometry).map((point) => [point.longitude, point.latitude]), editing ? 20 : undefined);
    }, 260);
    return () => window.clearTimeout(timer);
    // Solo al abrir otra ubicación o su editor, no en cada arrastre de vértice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedId, editing, mapRef]);

  // Nueva ubicación: al terminar de dibujar, la web selecciona la recién creada → abrir su ficha
  const idsBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (view.mode !== 'new') { idsBefore.current = null; return; }
    if (placingShape) { idsBefore.current ??= new Set(geofences.map((item) => item.id)); return; }
    if (idsBefore.current && selectedGeofenceId && !idsBefore.current.has(selectedGeofenceId)) {
      // Queda en el editor como borrador: se guarda recién con «Guardar cambios»
      setView({ mode: 'edit', id: selectedGeofenceId });
      setNotice('Ajusta la forma arrastrando los vértices o el borde y pulsa «Guardar geocerca».');
    }
  }, [view.mode, placingShape, selectedGeofenceId, geofences]);

  // Con un lugar marcado, el rectángulo o el círculo se dibuja a su alrededor sin otro clic
  const place = bridge?.place ?? null;
  const setPlace = bridge?.setPlace;
  useEffect(() => {
    if (view.mode === 'new' && placingShape === 'circle' && place) {
      handlePickPoint({ latitude: place.latitude, longitude: place.longitude });
    }
  }, [view.mode, placingShape, place, handlePickPoint]);
  // El marcador es provisional: desaparece al salir del editor
  const editorOpen = view.mode === 'new' || view.mode === 'edit';
  useEffect(() => { if (!editorOpen) setPlace?.(null); }, [editorOpen, setPlace]);
  useEffect(() => () => setPlace?.(null), [setPlace]);

  const open = (target: LocationRow, mode: 'detail' | 'edit' = 'detail', history = false) => {
    setNotice(null);
    setSavingName(null);
    setActionError(null);
    // Los puntos para mover la geocerca solo aparecen en el editor, y lo que se mueva
    // queda en borrador hasta «Guardar cambios» (nada se guarda solo)
    const handles = target.active && target.editable && mode === 'edit';
    if (handles) geofenceDraft.begin(target.id);
    setSelectedGeofenceId(handles ? target.id : null);
    setView(mode === 'detail' ? { mode, id: target.id, history } : { mode, id: target.id });
  };

  // «Ver en mapa» desde la lista: abre el mapa junto a la lista y encuadra la ubicación
  const showOnMap = (target: LocationRow) => {
    setShowMap(true);
    window.setTimeout(() => {
      mapRef.current?.resize();
      mapRef.current?.fitPoints?.(outline(target.geometry).map((point) => [point.longitude, point.latitude]));
    }, 260);
  };

  /** Activa o desactiva en el servidor (sedes y clientes) o quita la del navegador. Nunca borra. */
  const changeActive = async (target: LocationRow, active: boolean): Promise<boolean> => {
    setActionError(null);
    try {
      if (target.kind === 'sede') {
        await setPlantGeofenceActive(target.id, active);
        if (!active) handleRemoveGeofence(target.id);
        plantGeofenceSync.reload();
      } else if (!active) {
        // Una zona que solo vive en este navegador no pasa por el servidor
        if (target.storage === 'servidor' || target.kind === 'cliente') await remove(target.id);
        handleRemoveGeofence(target.id);
      } else {
        if (target.kind === 'cliente' && !target.clienteId) {
          throw new Error(`«${target.name}» no tiene cliente del ERP y no se puede volver a activar. Crea una nueva eligiendo al cliente.`);
        }
        // Sin color propio sigue con el de su categoría
        const record: GeofenceRecord = { id: target.id, name: target.name, geometry: target.geometry,
          color: target.colorOverride ?? undefined, classification: target.classification,
          purpose: target.kind === 'zona' ? 'zona' : 'cliente', clienteId: target.clienteId, otros: target.otros, address: target.address, place: target.place };
        await saveClientGeofence(record);
        reload();
      }
      return true;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'No se pudo cambiar el estado.';
      setActionError(reason);
      notifyError(`No se pudo ${active ? 'activar' : 'anular'} «${target.name}»`, reason);
      return false;
    }
  };

  const toggleActive = async (target: LocationRow) => {
    const question = target.kind === 'sede'
      ? `${target.active
        ? 'Dejará de usarse para detectar salidas y retornos de los camiones. No se borra: se puede volver a activar.'
        : 'Volverá a usarse para detectar salidas y retornos de los camiones.'}`
      : !target.active ? null
        : target.storage === 'servidor'
          ? 'Deja de verse en el mapa y en los celulares. No se borra: se puede volver a activar.'
          : 'Solo existe en este navegador, así que no se podrá recuperar.';
    const verb = !target.active ? 'Activar' : target.kind === 'sede' || target.storage === 'servidor' ? 'Anular' : 'Quitar';
    if (question && !(await askConfirmation({
      title: `¿${verb} «${target.name}»?`, text: question, confirmLabel: `Sí, ${verb.toLowerCase()}`, danger: target.active,
    }))) return;
    if (!(await changeActive(target, !target.active))) return;
    notifySuccess(target.active
      ? (target.storage === 'servidor' ? `«${target.name}» quedó anulada.` : `«${target.name}» se quitó de este navegador.`)
      : `«${target.name}» volvió a estar activa.`);
  };

  // Cualquier geocerca se puede editar; una desactivada no está en el mapa, así que primero se activa
  const edit = async (target: LocationRow) => {
    if (target.active) { open(target, 'edit'); return; }
    if (!(await askConfirmation({ title: `¿Activar «${target.name}» para editarla?`, confirmLabel: 'Activar y editar',
      text: 'Está anulada y no se ve en el mapa.' }))) return;
    if (!(await changeActive(target, true))) return;
    notifySuccess(`«${target.name}» volvió a estar activa.`);
    open(target, 'edit');
  };

  // Otra persona anuló la que está abierta en el editor: queda su ficha
  useCambios(['geocercas', 'sedes'], (cambios) => {
    if (view.mode === 'edit' && cambios.some(({ id, accion }) => id === view.id && accion === 'DESACTIVAR')) {
      setSelectedGeofenceId(null);
      setNotice(null);
      setView({ mode: 'detail', id: view.id });
    }
  });

  // Al abrir el editor, la geocerca puede llegar del servidor un momento después (recién activada):
  // en cuanto está en el mapa se seleccionan sus puntos de edición
  const editingId = view.mode === 'edit' && row?.active && row.editable ? row.id : null;
  const editingOnMap = editingId !== null && geofences.some((item) => item.id === editingId);
  useEffect(() => {
    if (editingOnMap && editingId && selectedGeofenceId !== editingId) setSelectedGeofenceId(editingId);
  }, [editingOnMap, editingId, selectedGeofenceId, setSelectedGeofenceId]);

  // Toques en el mapa: marcador → ficha de la ubicación; leyenda → Estilos del mapa
  const request = bridge?.request ?? null;
  useEffect(() => {
    if (!request || placingShape) return;
    bridge?.clear();
    if (request.kind === 'styles') { setView({ mode: 'styles' }); return; }
    // Con el editor abierto, tocar otro marcador no lo cierra (evita perder cambios)
    if (view.mode === 'edit' || view.mode === 'new') return;
    const target = rows.find((item) => item.id === request.id);
    if (target) open(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const exportRows = (visible: LocationRow[]) =>
    downloadText(`ubicaciones_${limaToday()}.csv`, locationsToCsv(visible));

  // El aviso de guardado sigue al servidor: «Guardando…», «se guardó» o el error real
  const syncError = status === 'error' ? error : plantGeofenceSync.status === 'error' ? plantGeofenceSync.error : null;
  const syncing = status === 'saving' || plantGeofenceSync.status === 'saving';
  const saveText = savingName && (syncError ? null : syncing ? `Guardando «${savingName}»…` : `«${savingName}» se guardó.`);
  const bannerError = actionError ?? (savingName ? syncError : null);
  // El aviso sale cuando el servidor respondió, no al pulsar «Guardar»
  const wasSyncing = useRef(false);
  useEffect(() => {
    if (syncing) { wasSyncing.current = true; return; }
    if (!wasSyncing.current) return;
    wasSyncing.current = false;
    if (!savingName) return;
    if (syncError) notifyError(`No se guardó «${savingName}»`, syncError);
    else { notifySuccess(`«${savingName}» se guardó`); setSavingName(null); }
  }, [syncing, syncError, savingName]);
  const banner = (notice || bannerError || saveText) && (
    <p className={bannerError ? 'ubicaciones__error' : 'ubicaciones__notice'} role={bannerError ? 'alert' : 'status'}>
      {bannerError ?? saveText ?? notice}
    </p>
  );

  let content;
  if (view.mode === 'styles') {
    content = (
      <MapStylesPanel styles={mapStyles.styles} stored={mapStyles.stored} error={mapStyles.error}
        counts={categoryCounts(rows)} onChange={mapStyles.setColor} onBack={() => setView({ mode: 'list' })} />
    );
  } else if (view.mode === 'new' || (view.mode === 'edit' && row)) {
    content = (
      <LocationEditor key={row?.id ?? 'nueva'} row={view.mode === 'edit' ? row : null} rows={rows} placing={placingShape}
        zonesOnServer={directory?.zones ?? false} shared={directory?.shared ?? false} withAddress={directory?.address ?? false} withPlace={directory?.place ?? false} styles={mapStyles.styles}
        isNew={geofenceDraft.isNew} geometryDirty={geofenceDraft.dirty}
        syncText={row?.kind === 'sede'
          ? (plantGeofenceSync.status === 'error' ? plantGeofenceSync.error ?? '' : SYNC_TEXT[plantGeofenceSync.status])
          : status === 'error' ? error ?? '' : SYNC_TEXT[status]}
        mode={geofenceMode} onModeChange={handleGeofenceModeChange}
        onStart={(shape, appearance, asBox) => {
          // Lo que se dibuja tocando el mapa necesita verlo; alrededor del marcador no hace falta
          if (shape === 'polygon' || !place) layout?.revealMap?.();
          handleStartGeofencePlacement(shape, appearance, asBox);
        }} onCancelPlacement={() => { handleCancelPlacement(); notify({ tone: 'info', title: 'Se canceló el dibujo de la geocerca' }); }}
        onSave={(appearance) => {
          // Recién aquí se guarda en el servidor (nombre, datos y forma juntos)
          handleGeofenceAppearanceChange(appearance);
          geofenceDraft.commit();
          setSelectedGeofenceId(null);
          setNotice(null);
          setSavingName(appearance.name.trim());
          if (row) setView({ mode: 'detail', id: row.id });
        }}
        onRadiusChange={(radius) => handleGeofenceRadiusChange(radius)}
        onBack={(discarded) => {
          // Sin guardar: la geocerca vuelve a como estaba (una nueva se quita) y deja de ser editable
          const wasNew = geofenceDraft.isNew;
          if (discarded) {
            notify({ tone: 'info', title: wasNew ? 'Geocerca nueva cancelada' : `Cambios cancelados en «${row?.name}»`,
              text: wasNew ? 'No se guardó nada.' : 'Quedó como estaba.' });
          }
          geofenceDraft.discard();
          setSelectedGeofenceId(null);
          setNotice(null);
          setView(row && !wasNew ? { mode: 'detail', id: row.id } : { mode: 'list' });
        }}
        place={place}
        onGoToPlace={({ name, address, latitude, longitude }) => {
          mapRef.current?.fitPoints?.([[longitude, latitude]], PLACE_ZOOM);
          setPlace?.({ name, address, latitude, longitude, previous: [] });
        }}
        onClearPlace={() => setPlace?.(null)}
        onResetPlace={() => {
          if (!place) return;
          const original = resetPin(place);
          setPlace?.(original);
          mapRef.current?.fitPoints?.([[original.longitude, original.latitude]], PLACE_ZOOM);
        }}
        onAdjustPlace={() => {
          layout?.revealMap?.();
          if (place) mapRef.current?.fitPoints?.([[place.longitude, place.latitude]], PLACE_ZOOM + 1);
        }}
        onOpenRegistered={(target) => { geofenceDraft.discard(); setPlace?.(null); open(target); }}
        onEditSede={(sede) => { setPlace?.(null); void edit(sede); }} />
    );
  } else if ((view.mode === 'detail' || view.mode === 'edit') && !row && !dataReady) {
    content = <p className="ubicaciones__empty" role="status">Cargando la ubicación…</p>;
  } else if (view.mode === 'detail' && row) {
    content = (
      <LocationDetail row={row} rows={rows} date={date} onDateChange={setDate} initialHistoryOpen={view.history ?? false}
        onBack={() => setView({ mode: 'list' })} onEdit={() => void edit(row)}
        onToggleActive={() => void toggleActive(row)} />
    );
  } else {
    content = (
      <LocationsDirectory rows={rows} totalUnits={units.filter((unit) => !unit.placa.startsWith('CEL-')).length}
        loading={status === 'loading'}
        error={status === 'error' ? error : plantGeofenceSync.status === 'error' ? plantGeofenceSync.error : null}
        mapVisible={showMap} onMapVisibleChange={setShowMap}
        onOpen={(target) => open(target)} onEdit={(target) => void edit(target)}
        onShowOnMap={showOnMap} onHistory={(target) => open(target, 'detail', true)}
        onToggleActive={(target) => void toggleActive(target)}
        onNew={() => { setNotice(null); setView({ mode: 'new' }); }}
        onImport={() => setImportOpen(true)} onExport={exportRows}
        category={bridge?.category ?? 'todas'} onCategoryChange={(next) => bridge?.setCategory(next)}
        onStyles={() => setView({ mode: 'styles' })} />
    );
  }

  return (
    <div className="ubicaciones-page">
      {banner}
      {content}
      <ImportLocationsDialog visible={importOpen} zonesOnServer={directory?.zones ?? false}
        onHide={() => setImportOpen(false)}
        onImported={(created) => { notifySuccess(`Se importaron ${created} ${created === 1 ? 'ubicación' : 'ubicaciones'}.`); reload(); }} />
    </div>
  );
}
