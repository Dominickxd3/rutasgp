import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ForwardedRef } from 'react';

import type { FleetUnit } from '../../../flota/tipos/fleet.types';
import { FOCUS_ZOOM, REVEAL_ZOOM } from '../map.config';
import type { FleetMapHandle, FleetMapProps, PlaceInfo } from '../map.types';
import { closeBusinessInfo, getGoogleMap, type GoogleMapInstance } from './google-map-instance';

/** Margen al encuadrar una ruta: deja libre la ficha inferior, que si no tapa al camión. */
function routePadding(element: HTMLElement): google.maps.Padding {
  const { clientHeight, clientWidth } = element;
  const side = Math.min(70, clientWidth * 0.15);
  const card = document.querySelector<HTMLElement>('.map-floating-trip-card');
  return {
    top: Math.min(90, clientHeight * 0.15),
    bottom: Math.min((card?.offsetHeight ?? 0) + 80, clientHeight * 0.5),
    left: side,
    right: side,
  };
}

function boundsOf(points: Array<[number, number]>): google.maps.LatLngBounds {
  const bounds = new google.maps.LatLngBounds();
  points.forEach(([lng, lat]) => bounds.extend({ lat, lng }));
  return bounds;
}

/** Acerca el mapa a un punto con animación, sin alejarlo si ya está más cerca. */
function flyTo(map: google.maps.Map, lng: number, lat: number, minZoom: number): void {
  map.panTo({ lat, lng });
  if ((map.getZoom() ?? 0) < minZoom) map.setZoom(minZoom);
}

/**
 * Misma interfaz que el mapa anterior (FleetMapProps / FleetMapHandle), sobre la
 * instancia única de Google Maps. Cada efecto actualiza solo su capa.
 */
export function useGoogleFleetMap(props: FleetMapProps, ref: ForwardedRef<FleetMapHandle>) {
  const {
    units, onSelect, geofences, geofenceRecords, geofence, geofenceKeepsBox = false, draftVertices, placingShape,
    onPickPoint, onDraftVertexMove, onGeofenceChange, history, showGpsGaps, mobileLive = null, geofenceLabels = null, onGeofenceLabelSelect, unitPlaces,
    mapProvider = 'google', onMapProviderFailure, selectedStop = null, revealStop = false, onStopSelect, playback = null,
    placePin = null, onPlacePinMove,
  } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [gmap, setGmap] = useState<GoogleMapInstance | null>(null);
  const historyFitKeyRef = useRef<string | null>(null);
  const focusTimerRef = useRef<number | null>(null);
  const failureRef = useRef(onMapProviderFailure);
  failureRef.current = onMapProviderFailure;

  // Montaje: se engancha el mismo <div> del mapa en este contenedor (nunca se crea otro mapa)
  useEffect(() => {
    let active = true;
    let attached: GoogleMapInstance | null = null;
    const container = containerRef.current;
    void getGoogleMap().then((instance) => {
      if (!active || !container) return;
      container.appendChild(instance.element);
      attached = instance;
      setGmap(instance);
    }).catch(() => {
      if (active) failureRef.current?.();
    });
    return () => {
      active = false;
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
      attached?.units.closePopup();
      if (attached && attached.element.parentElement === container) container?.removeChild(attached.element);
    };
  }, []);

  if (gmap) {
    gmap.handlers = { onSelect, onPickPoint, onDraftVertexMove, onGeofenceChange, onPlacePinMove };
  }

  useEffect(() => {
    gmap?.map.setMapTypeId(mapProvider === 'google-satellite' ? 'hybrid' : 'roadmap');
  }, [gmap, mapProvider]);

  useEffect(() => { gmap?.units.update(units); }, [gmap, units]);

  useEffect(() => {
    gmap?.geofences.sync(geofences, geofenceRecords, geofence, geofenceKeepsBox);
    // Los camiones separados no deben salirse de la geocerca donde están
    gmap?.units.setBoundaries([...geofences, ...(geofenceRecords ?? []).map((record) => record.geometry)]);
  }, [gmap, geofences, geofenceRecords, geofence, geofenceKeepsBox]);

  useEffect(() => {
    if (!gmap) return;
    gmap.placing = placingShape;
    gmap.geofences.setPlacing(placingShape !== null);
    // Al dibujar, tocar un negocio también marca un punto
    gmap.map.setOptions({ draggableCursor: placingShape ? 'crosshair' : null, clickableIcons: placingShape === null });
  }, [gmap, placingShape]);

  useEffect(() => {
    gmap?.geofences.syncDraft(draftVertices, placingShape === 'polygon', null);
  }, [gmap, draftVertices, placingShape]);

  useEffect(() => { gmap?.placePin.sync(placePin, placingShape !== null); }, [gmap, placePin, placingShape]);

  useEffect(() => { gmap?.mobile.update(mobileLive); }, [gmap, mobileLive]);

  useEffect(() => { if (unitPlaces) gmap?.units.setPlaces(unitPlaces); }, [gmap, unitPlaces]);
  useEffect(() => { gmap?.labels.sync(geofenceLabels); }, [gmap, geofenceLabels]);
  // Sin íconos, o al abrir un recorrido, se cierra la información de la ubicación
  const placeMarkersShown = geofenceLabels !== null;
  const tripOpen = history !== null;
  useEffect(() => { if (!placeMarkersShown || tripOpen) gmap?.geofences.closeInfo(); }, [gmap, placeMarkersShown, tripOpen]);
  // Sedes cuyo marcador ya dice cuántos vehículos hay dentro
  useEffect(() => {
    gmap?.units.setCountedAreas((geofenceLabels ?? []).filter((label) => label.count !== null).map((label) => label.area));
  }, [gmap, geofenceLabels]);
  const vehiclesShown = units.length > 0;
  useEffect(() => { gmap?.labels.setVehiclesShown(vehiclesShown); }, [gmap, vehiclesShown]);
  const labelSelectRef = useRef(onGeofenceLabelSelect);
  labelSelectRef.current = onGeofenceLabelSelect;
  useEffect(() => { gmap?.labels.setOnSelect((id) => labelSelectRef.current?.(id)); }, [gmap]);

  useEffect(() => { gmap?.history.setShowGaps(showGpsGaps); }, [gmap, showGpsGaps]);
  const stopSelectRef = useRef(onStopSelect);
  stopSelectRef.current = onStopSelect;
  useEffect(() => { gmap?.history.setOnStopSelect((stop) => stopSelectRef.current?.(stop)); }, [gmap]);

  useEffect(() => {
    if (!gmap) return;
    gmap.history.update(history);
    if (!history || history.result.points.length === 0) {
      historyFitKeyRef.current = null;
      return;
    }
    // En una ruta en vivo cambia `to` cada 30 s: se encuadra solo al abrir el recorrido
    const key = `${history.result.vehicleId}|${history.result.interval.from}`;
    if (historyFitKeyRef.current === key) return;
    historyFitKeyRef.current = key;
    const points = history.result.points.map((point): [number, number] => [point.longitude, point.latitude]);
    gmap.map.fitBounds(boundsOf(points), routePadding(gmap.element));
    google.maps.event.addListenerOnce(gmap.map, 'idle', () => {
      if ((gmap.map.getZoom() ?? 0) > 17) gmap.map.setZoom(17);
    });
  }, [gmap, history]);
  // Después de dibujar el recorrido: parada elegida y posición del reproductor
  useEffect(() => { gmap?.history.selectStop(selectedStop, revealStop); }, [gmap, history, selectedStop, revealStop]);
  useEffect(() => { gmap?.history.setPlayback(playback); }, [gmap, history, playback]);

  // Si el contenedor cambia de tamaño (panel lateral, pantalla completa), Google se ajusta solo.
  const resize = useCallback((): void => {
    if (gmap) google.maps.event.trigger(gmap.map, 'resize');
  }, [gmap]);

  const focusUnit = useCallback((unit: FleetUnit, options?: { popup?: boolean }): void => {
    if (!gmap) return;
    // Lo bastante cerca para verlo aunque esté dentro de una sede
    flyTo(gmap.map, unit.longitud, unit.latitud, Math.max(FOCUS_ZOOM, REVEAL_ZOOM));
    gmap.units.select(unit.idUnidad);
    closeBusinessInfo(gmap.map);
    // Una sola ventana a la vez: la del vehículo reemplaza a la de la ubicación
    gmap.geofences.closeInfo();
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    if (options?.popup === false) { gmap.units.closePopup(); return; }
    focusTimerRef.current = window.setTimeout(() => {
      gmap.units.showPopup(gmap.units.find(unit.idUnidad) ?? unit);
      focusTimerRef.current = null;
    }, 450);
  }, [gmap]);

  const fitAll = useCallback((): void => {
    if (!gmap) return;
    const all = gmap.units.all;
    if (all.length === 0) return;
    gmap.units.closePopup();
    const points = all.map((unit): [number, number] => [unit.longitud, unit.latitud]);
    const bounds = boundsOf(points);
    if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
      flyTo(gmap.map, points[0][0], points[0][1], 15);
      return;
    }
    gmap.map.fitBounds(bounds, 72);
    google.maps.event.addListenerOnce(gmap.map, 'idle', () => {
      if ((gmap.map.getZoom() ?? 0) > 15) gmap.map.setZoom(15);
    });
  }, [gmap]);

  const panTo = useCallback((lngLat: [number, number]): void => {
    gmap?.map.panTo({ lat: lngLat[1], lng: lngLat[0] });
  }, [gmap]);

  /** Encuadra un conjunto de puntos [lng, lat]; con uno solo, acerca el mapa a él. */
  const fitPoints = useCallback((points: [number, number][], maxZoom?: number): void => {
    if (!gmap || points.length === 0) return;
    if (points.length === 1) {
      flyTo(gmap.map, points[0][0], points[0][1], maxZoom ?? 16);
      return;
    }
    gmap.map.fitBounds(boundsOf(points), routePadding(gmap.element));
    google.maps.event.addListenerOnce(gmap.map, 'idle', () => {
      if ((gmap.map.getZoom() ?? 0) > (maxZoom ?? 17)) gmap.map.setZoom(maxZoom ?? 17);
    });
  }, [gmap]);

  const zoomInAt = useCallback(([lng, lat]: [number, number], minZoom = 0): void => {
    if (!gmap) return;
    gmap.geofences.closeInfo();
    gmap.map.panTo({ lat, lng });
    gmap.map.setZoom(Math.min(21, Math.max(minZoom, (gmap.map.getZoom() ?? 16) + 1)));
  }, [gmap]);

  const showPlaceInfo = useCallback((info: PlaceInfo): void => {
    if (!gmap) return;
    // Desde lejos primero se acerca; si ya está cerca, el mapa no se mueve
    if ((gmap.map.getZoom() ?? 0) < FOCUS_ZOOM) {
      gmap.map.panTo({ lat: info.position.latitude, lng: info.position.longitude });
      gmap.map.setZoom(FOCUS_ZOOM);
    }
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    gmap.units.closePopup();
    closeBusinessInfo(gmap.map);
    gmap.geofences.showInfo(info);
  }, [gmap]);

  useImperativeHandle(ref, () => ({ focusUnit, fitAll, resize, panTo, fitPoints, zoomInAt, showPlaceInfo }),
    [focusUnit, fitAll, resize, panTo, fitPoints, zoomInAt, showPlaceInfo]);
  return containerRef;
}
