import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useMapProvider } from '../hooks/useMapProvider';
import { FleetMap } from './FleetMap';
import { MapProviderSelector } from './MapProviderSelector';
import { useAppState } from '../../../contexto/AppStateContext';
import { MIN_POLYGON_VERTICES } from '../../../utilidades/geo';
import { useFocusedDevice } from '../../celulares/hooks/focusedDevice.store';
import { useMobileLive } from '../../celulares/hooks/useMobileLive';
import { PhoneComparisonCard } from '../../celulares/componentes/PhoneComparisonCard';
import { comparisonPoints, filterTracks, type VisibleTracks } from '../../celulares/utilidades/phone-comparison.utils';
import { TripPlayer } from '../../recorridos/componentes/TripPlayer';
import { tripFocus, useTripFocus } from '../../recorridos/hooks/tripFocus.store';
import { buildTimeline, followRoad, positionAt } from '../../recorridos/utilidades/trip-playback';
import { useUnitPlaces } from '../../flota/hooks/useUnitPlaces';
import { buildGeofenceLabels, geofenceLabelPoint } from '../../geocercas/utilidades/geofence-labels';
import { movePin } from '../../geocercas/utilidades/place-pin';
import { PlaceBar } from '../../geocercas/componentes/PlaceBar';
import { LocationsMapLegend } from '../../geocercas/componentes/LocationsMapLegend';
import { locationCategory, resolveColor } from '../../geocercas/utilidades/location-category';
import type { MapStyleCategory } from '../../geocercas/configuracion/map-styles.config';
import type { LocationsMapBridge } from '../../geocercas/tipos/locations-map.types';
import { outline } from '../../geocercas/utilidades/geofence-overlap';
import { unitsBySede } from '../../geocercas/utilidades/units-by-area';
import { useMapLayers } from '../hooks/useMapLayers';
import { REVEAL_ZOOM } from '../mapa/map.config';
import { mapModuleFromPath } from '../utilidades/map-layers';
import { MapLayersMenu } from './MapLayersMenu';
import { LegendRow, MapLegend } from './MapLegend';

interface MonitoringMapProps {
  onToggleMobileNav?: () => void;
  /** Ubicación abierta en la pantalla de geocercas (se resalta su nombre). */
  focusedLocationId?: string | null;
  /** Pantalla de ubicaciones: filtro de clasificación y toques en marcadores y leyenda. */
  locationsBridge?: LocationsMapBridge | null;
}

/** Categoría en el mapa; las geocercas antiguas sin tipo eran de planta. */
function mapCategory(record: Parameters<typeof locationCategory>[0]): MapStyleCategory {
  return record.purpose || record.sedeNombre ? locationCategory(record) : 'sede';
}

export function MonitoringMap({ focusedLocationId = null, locationsBridge = null }: MonitoringMapProps = {}) {
  const {
    units,
    selectedTrip,
    setSelectedTrip,
    setHistory,
    setSelectedUnit,
    error,
    hasLoaded,
    refresh,
    geofences,
    geofence,
    draftVertices,
    placingShape,
    history,
    showGpsGaps,
    mapRef,
    focusUnit,
    fitAll,
    handlePickPoint,
    handleDraftVertexMove,
    handleGeofenceChange,
    geofenceMode,
    geofenceDraft,
    handleCancelPlacement,
    handleUndoDraftVertex,
    handleFinishPolygon,
    phoneOverlay,
    setPhoneOverlay,
    mapStyles,
  } = useAppState();

  const unitPlaces = useUnitPlaces();
  const location = useLocation();
  const isTripsRoute = location.pathname.startsWith('/monitoreo/recorridos');
  const isFleetRoute = location.pathname.startsWith('/monitoreo/flota');
  // En vivo y Recorridos muestran la ficha del vehículo en el panel: sin globo en escritorio
  const hasVehiclePanel = isFleetRoute || location.pathname.startsWith('/monitoreo/recorridos');
  // Los puntos para mover una geocerca solo aparecen en su pantalla, para no moverla sin querer
  const canEditGeofence = location.pathname.startsWith('/monitoreo/geocercas');
  // Capas del menú «Capas»: cada módulo (En vivo, Recorridos, Historial, Geocercas) guarda las suyas
  const mapLayers = useMapLayers(mapModuleFromPath(location.pathname));
  const layers = mapLayers.layers;
  // Mientras se edita un perímetro se ocultan camiones y marcadores para no estorbar
  const editingPerimeter = canEditGeofence && geofence !== null;

  // Cada geocerca con el color de su categoría (Estilos del mapa) o el propio. Cambiar un
  // color solo cambia el estilo de las figuras: el mapa no se vuelve a crear
  const styles = mapStyles.styles;
  const categoryFilter = canEditGeofence ? locationsBridge?.category ?? 'todas' : 'todas';
  const styledGeofences = useMemo(() => geofences
    .map((record) => ({ ...record, color: resolveColor(record, styles) }))
    // Capas (sedes, clientes, zonas) y filtro de clasificación; la que se edita nunca se oculta
    .filter((record) => {
      if (record.geometry === geofence) return true;
      const category = mapCategory(record);
      const layerOn = category === 'sede' ? layers.sedes : category === 'zona' ? layers.zonas : layers.clientes;
      return layerOn && (categoryFilter === 'todas' || category === categoryFilter);
    }),
  [geofences, styles, categoryFilter, geofence, layers.sedes, layers.zonas, layers.clientes]);
  // Perímetros apagados: quedan solo los marcadores (y el que se está editando)
  const drawnGeofences = useMemo(
    () => (layers.perimetros ? styledGeofences : styledGeofences.filter((record) => record.geometry === geofence)),
    [layers.perimetros, styledGeofences, geofence],
  );
  // Ocupación de cada sede: camiones dentro ahora (los celulares CEL- no cuentan)
  const sedeCounts = useMemo(() => {
    const trucks = units.filter((unit) => !unit.placa.toUpperCase().startsWith('CEL-'));
    const sedes = geofences.filter((record) => mapCategory(record) === 'sede');
    const inside = unitsBySede(trucks, sedes.map((record) => record.geometry));
    return new Map(sedes.map((record) => [record.id, inside.get(record.geometry)?.length ?? 0]));
  }, [geofences, units]);
  const categoryCount = useMemo(() => {
    const counts: Record<MapStyleCategory, number> = { principal: 0, directo: 0, tercero: 0, sede: 0, zona: 0, sin_clasificar: 0 };
    for (const record of geofences) counts[mapCategory(record)] += 1;
    return counts;
  }, [geofences]);
  const filterSelectedTrip = layers.recorridos;
  const filterOtherTrips = layers.otrosVehiculos;
  const [followTruck, setFollowTruck] = useState(false);
  const baseMap = useMapProvider();
  // Celulares GPSCamiones: recorrido en naranja junto al del camión en azul.
  // En vivo es opcional (apagado por defecto); en Rutas y recorridos se dibuja
  // el celular elegido en la lista.
  const phonesEnabled = layers.celulares && !isTripsRoute;
  const mobileLive = useMobileLive(phonesEnabled);
  const [visibleTracks, setVisibleTracks] = useState<VisibleTracks>({ phone: true, truck: true });
  const comparedDevice = isTripsRoute ? phoneOverlay?.devices[0] ?? null : null;
  const tripsOverlay = useMemo(() => filterTracks(phoneOverlay, visibleTracks), [phoneOverlay, visibleTracks]);
  useEffect(() => setVisibleTracks({ phone: true, truck: true }), [comparedDevice?.deviceId]);
  // Celulares GPS: solo la última posición del celular abierto (con su fecha si es antigua)
  const focusedPhone = useFocusedDevice();
  const mobileOverlay = focusedPhone ? focusedPhone.overlay
    : isTripsRoute ? (layers.celulares ? tripsOverlay : null) : phonesEnabled ? mobileLive.data : null;

  const showLoadingOverlay = !hasLoaded;
  const showErrorOverlay = hasLoaded && units.length === 0 && error !== null;
  const showEmptyOverlay = hasLoaded && units.length === 0 && error === null;

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  };

  // Posición en vivo del camión, solo si el recorrido sigue abierto: en uno terminado
  // el camión ya está en otro lugar y parecería parte de ese recorrido.
  const matchingUnit = useMemo(() => {
    return selectedTrip && !selectedTrip.fechaFinUtc ? units.find((u) => u.placa === selectedTrip.placa) ?? null : null;
  }, [units, selectedTrip]);

  // Si hay un camión/recorrido seleccionado, solo mostramos ese camión (a menos que se active "Otros recorridos")
  const displayedUnits = useMemo(() => {
    // Con un celular abierto, junto a él solo queda su vehículo
    if (focusedPhone) return units.filter((unit) => unit.placa === focusedPhone.plate);
    if (comparedDevice && !filterOtherTrips) {
      // La posición en vivo solo corresponde a la ruta si se compara el día de hoy
      const isLive = Date.now() - Date.parse(phoneOverlay?.to ?? '') < 10 * 60_000;
      return isLive && visibleTracks.truck
        ? units.filter((unit) => unit.placa === comparedDevice.truck?.plate)
        : [];
    }
    if (selectedTrip) {
      if (filterOtherTrips) return units;
      return matchingUnit ? [matchingUnit] : [];
    }
    return units;
  }, [units, selectedTrip, filterOtherTrips, matchingUnit, comparedDevice, phoneOverlay?.to, visibleTracks.truck, focusedPhone]);

  // Marcador por geocerca (edificio para sedes, persona para clientes), en todos los mapas.
  // El contador solo cuando se ve toda la flota: junto a un único recorrido confundiría
  const countingSedes = displayedUnits === units;
  const geofenceLabels = useMemo(
    () => (editingPerimeter ? null : buildGeofenceLabels(styledGeofences, focusedLocationId, styles,
      { counts: countingSedes ? sedeCounts : undefined, named: layers.nombres })),
    [editingPerimeter, styledGeofences, focusedLocationId, styles, countingSedes, sedeCounts, layers.nombres],
  );

  // Auto-seguir la posición del camión en el mapa si está activo followTruck y se actualiza el GPS
  useEffect(() => {
    if (!followTruck || !matchingUnit || !mapRef.current) return;
    mapRef.current.panTo?.([matchingUnit.longitud, matchingUnit.latitud]);
  }, [followTruck, matchingUnit?.latitud, matchingUnit?.longitud, mapRef]);

  const phoneCoverage = history?.result.coverage?.coveredCuts ? history.result.coverage : null;
  // Cortes cubiertos o tramos estimados que el celular a bordo completó
  const showPhoneLegend = phoneCoverage !== null
    || Boolean(history?.result.roadSegments?.some((segment) => segment.role === 'phone-cover'));
  // Parada elegida y posición del reproductor, compartidas con el panel de Recorridos
  const tripFocusState = useTripFocus();
  const playbackTimeline = useMemo(() => {
    const timeline = history && buildTimeline(history.result);
    return timeline && followRoad(timeline, history.result.roadSegments);
  }, [history]);
  const playback = useMemo(
    () => (playbackTimeline && tripFocusState.playTime !== null ? positionAt(playbackTimeline, tripFocusState.playTime) : null),
    [playbackTimeline, tripFocusState.playTime],
  );
  // Leyenda: encendida/detenida solo con la capa de vehículos; paradas solo con un recorrido a la vista
  const showLocationsLegend = canEditGeofence && locationsBridge !== null;
  const showVehicleLegend = layers.vehiculos && !editingPerimeter && !history && displayedUnits.length > 0;
  const showRouteLegend = Boolean(history && filterSelectedTrip);

  // Lugar buscado: al dibujar la geocerca nueva, sus puntos de edición reemplazan al marcador
  const place = canEditGeofence ? locationsBridge?.place ?? null : null;
  const pinVisible = place !== null && !(geofence && geofenceDraft.isNew);

  /** Encuadra todas las ubicaciones visibles. */
  const fitLocations = () => {
    const points = styledGeofences.flatMap((record) => outline(record.geometry))
      .map((point) => [point.longitude, point.latitude] as [number, number]);
    if (points.length) mapRef.current?.fitPoints?.(points);
  };

  return (
    <section className={`app-map ${selectedTrip ? 'has-trip-player' : ''}`} aria-label="Mapa de la flota">
      {/* Top Floating Toolbar (Screenshot style) */}
      <div className="map-top-bar map-top-bar--recorridos">
        {/* Capas y encuadrar ubicaciones (izquierda); Mapa/Satélite y pantalla completa (derecha) */}
        <div className="map-controls-left">
          <MapLayersMenu layers={layers} available={mapLayers.available} visible={mapLayers.visible}
            onToggle={mapLayers.toggle} onReset={mapLayers.reset} />
          <button type="button" className="map-control-btn map-control-btn--icon" onClick={fitLocations}
            title="Encuadrar todas las ubicaciones" aria-label="Encuadrar todas las ubicaciones"
            disabled={!styledGeofences.length}>
            <i className="pi pi-compass" aria-hidden="true" />
          </button>
        </div>

        {/* Map / Satellite switch & Fullscreen */}
        <div className="map-mode-controls">
          <MapProviderSelector value={baseMap.provider} providers={baseMap.providers} onChange={baseMap.select} />

          <button
            type="button"
            className="map-fullscreen-btn"
            title="Pantalla completa"
            aria-label="Pantalla completa"
            onClick={toggleFullscreen}
          >
            <i className="pi pi-expand" />
          </button>
        </div>
      </div>

      <FleetMap
        ref={mapRef}
        units={layers.vehiculos && !editingPerimeter ? displayedUnits : []}
        // En vivo (escritorio) la ficha del vehículo va en el panel; en el resto, el globo del mapa
        onSelect={(unit) => focusUnit(unit, { popup: !(hasVehiclePanel && window.matchMedia('(min-width: 901px)').matches) })}
        geofences={drawnGeofences.map((item) => item.geometry)}
        geofenceRecords={drawnGeofences}
        geofence={canEditGeofence ? geofence : null}
        geofenceKeepsBox={geofenceMode === 'box'}
        draftVertices={draftVertices}
        placingShape={placingShape}
        onPickPoint={handlePickPoint}
        onDraftVertexMove={handleDraftVertexMove}
        onGeofenceChange={handleGeofenceChange}
        history={filterSelectedTrip && history
          ? (layers.paradas ? history : { ...history, result: { ...history.result, stops: [] } })
          : null}
        showGpsGaps={showGpsGaps}
        selectedStop={tripFocusState.stop}
        revealStop={tripFocusState.stopFrom === 'panel'}
        onStopSelect={(stop) => {
          tripFocus.selectStop(stop, 'map');
          const from = stop ? playbackTimeline?.stops[stop - 1]?.from : undefined;
          if (from !== undefined) tripFocus.setPlayTime(from);
        }}
        playback={playback}
        mobileLive={mobileOverlay}
        geofenceLabels={geofenceLabels}
        unitPlaces={unitPlaces}
        onGeofenceLabelSelect={locationsBridge
          ? (id) => locationsBridge.send({ kind: 'open', id })
          : (id) => {
            const record = geofences.find((item) => item.id === id);
            if (!record) return;
            const position = geofenceLabelPoint(record.geometry);
            // La sede acerca el mapa hasta que se ven sus camiones; las demás se acercan y muestran sus datos
            if (countingSedes && mapCategory(record) === 'sede') {
              mapRef.current?.zoomInAt?.([position.longitude, position.latitude], REVEAL_ZOOM);
              return;
            }
            mapRef.current?.showPlaceInfo?.({ title: record.name || 'Geocerca', position,
              detail: record.purpose === 'cliente' ? 'Ubicación de cliente' : record.sedeNombre || 'Zona' });
          }}
        placePin={pinVisible ? place : null}
        onPlacePinMove={(point) => { if (place) locationsBridge?.setPlace(movePin(place, point)); }}
        mapProvider={baseMap.provider}
        onMapProviderFailure={baseMap.handleFailure}
      />

      {place && (
        <PlaceBar place={place} delimited={geofence !== null} movable={pinVisible && !placingShape}
          onRestore={(restored) => {
            locationsBridge?.setPlace(restored);
            mapRef.current?.panTo?.([restored.longitude, restored.latitude]);
          }}
          onCenter={(zoom) => mapRef.current?.fitPoints?.([[place.longitude, place.latitude]], zoom)} />
      )}

      {baseMap.notice && (
        <div className="map-provider-notice" role="status">
          <i className="pi pi-info-circle" aria-hidden="true" />
          <span>{baseMap.notice}</span>
          <button type="button" onClick={baseMap.dismissNotice}>Entendido</button>
        </div>
      )}

      {/* Una sola leyenda, compacta y plegable */}
      {(showLocationsLegend || showVehicleLegend || showRouteLegend) && (
        <MapLegend title={showLocationsLegend ? 'Ubicaciones' : 'Leyenda'}>
          {showLocationsLegend && locationsBridge && (
            <LocationsMapLegend styles={styles} counts={categoryCount} category={locationsBridge.category}
              onCategoryChange={locationsBridge.setCategory} />
          )}
          {showVehicleLegend && (
            <div className={showLocationsLegend ? 'map-legend-box__section' : undefined}>
              {showLocationsLegend && <small>Vehículos</small>}
              <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--on" />} label="Motor encendido" />
              <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--off" />} label="Motor apagado" />
            </div>
          )}
          {showRouteLegend && (
            <div className={showVehicleLegend || showLocationsLegend ? 'map-legend-box__section' : undefined}>
              <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--route" />} label="Recorrido GPS" />
              <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--estimated" />} label="Tramo estimado" />
              {showGpsGaps && <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--nosignal" />} label="Sin señal GPS" />}
              {layers.paradas && <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--stop" />} label="Parada" />}
              <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--departure" />} label="Salida de planta" />
              <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--arrival" />} label="Retorno a planta" />
              {showPhoneLegend && (
                <LegendRow swatch={<i className="map-legend-box__swatch map-legend-box__swatch--phone" />} label="Cubierto por celular" />
              )}
            </div>
          )}
        </MapLegend>
      )}

      {comparedDevice && !selectedTrip && (
        <PhoneComparisonCard
          device={comparedDevice}
          visible={visibleTracks}
          onVisibleChange={setVisibleTracks}
          onFit={() => mapRef.current?.fitPoints?.(comparisonPoints(comparedDevice))}
          onClose={() => setPhoneOverlay(null)}
        />
      )}

      {/* Reproductor del recorrido elegido (reemplaza la tarjeta flotante) */}
      {selectedTrip && (
        <TripPlayer
          trip={selectedTrip}
          history={history}
          liveSpeed={matchingUnit ? matchingUnit.velocidad : null}
          phoneCoverage={phoneCoverage}
          following={followTruck}
          onToggleFollow={() => {
            setFollowTruck((prev) => !prev);
            if (matchingUnit) mapRef.current?.panTo?.([matchingUnit.longitud, matchingUnit.latitud]);
          }}
          onFitRoute={() => {
            setFollowTruck(false); // si no, el mapa vuelve al camión
            mapRef.current?.fitPoints?.((history?.result.points ?? []).map((point) => [point.longitude, point.latitude]));
          }}
          onClose={() => {
            setSelectedTrip(null);
            setHistory(null);
            setSelectedUnit(null);
            fitAll();
          }}
        />
      )}

      {/* Geofence Placement Hints */}
      {placingShape === 'circle' && (
        <div className="geofence-hint" role="status">
          <i className="pi pi-map-marker" aria-hidden="true" />
          <span>Haz clic en el mapa para fijar el centro de la geocerca.</span>
          <button
            type="button"
            className="geofence-hint__cancel"
            onClick={handleCancelPlacement}
          >
            Cancelar
          </button>
        </div>
      )}

      {placingShape === 'polygon' && (
        <div className="geofence-hint" role="status">
          <i className="pi pi-pencil" aria-hidden="true" />
          <span>
            {draftVertices.length === 0
              ? 'Haz clic en el mapa para agregar el primer vértice.'
              : `${draftVertices.length} ${
                  draftVertices.length === 1 ? 'vértice' : 'vértices'
                } · Haz clic para agregar más.`}
          </span>
          {draftVertices.length > 0 && (
            <button
              type="button"
              className="geofence-hint__undo"
              onClick={handleUndoDraftVertex}
            >
              Deshacer
            </button>
          )}
          <button
            type="button"
            className="geofence-hint__action"
            disabled={draftVertices.length < MIN_POLYGON_VERTICES}
            onClick={handleFinishPolygon}
          >
            Cerrar
          </button>
          <button
            type="button"
            className="geofence-hint__cancel"
            onClick={handleCancelPlacement}
          >
            Cancelar
          </button>
        </div>
      )}

      {showLoadingOverlay && (
        <div className="map-overlay">
          <div className="map-overlay__card">
            <ProgressSpinner
              style={{ width: '54px', height: '54px' }}
              strokeWidth="4"
            />
            <h2>Conectando con la flota</h2>
            <p>Consultando las últimas posiciones del GPS.</p>
          </div>
        </div>
      )}

      {showErrorOverlay && (
        <div className="map-overlay">
          <div className="map-overlay__card">
            <i className="pi pi-wifi map-overlay__icon" aria-hidden="true" />
            <h2>Sin conexión con la API</h2>
            <p>{error}</p>
            <Button
              label="Reintentar"
              icon="pi pi-refresh"
              size="small"
              onClick={refresh}
            />
          </div>
        </div>
      )}

      {showEmptyOverlay && (
        <div className="map-overlay">
          <div className="map-overlay__card">
            <i
              className="pi pi-map-marker map-overlay__icon"
              aria-hidden="true"
            />
            <h2>Sin unidades para mostrar</h2>
            <p>El proveedor no reportó posiciones válidas.</p>
            <Button
              label="Reintentar"
              icon="pi pi-refresh"
              size="small"
              onClick={refresh}
            />
          </div>
        </div>
      )}
    </section>
  );
}
