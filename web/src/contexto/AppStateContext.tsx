import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import type { FleetMapHandle } from '../modulos/monitoreo/componentes/FleetMap';
import { useFleet } from '../modulos/flota/hooks/useFleet';
import {
  clampGeofenceRadius,
  DEFAULT_GEOFENCE_RADIUS,
  DEFAULT_CLIENT_GEOFENCE_RADIUS,
  destinationPoint,
  distanceMeters,
  MIN_POLYGON_VERTICES,
  polygonAreaMeters,
  polygonContains,
  type LatLng,
} from '../utilidades/geo';
import { loadGeofences, saveGeofences } from '../utilidades/geofenceStorage';
import type { FleetSnapshot, FleetUnit } from '../modulos/flota/tipos/fleet.types';
import type {
  Geofence,
  GeofenceRecord,
  GeofenceShape,
  GeofenceAppearance,
} from '../modulos/geocercas/tipos/geofence.types';
import { convertShape, keepRectangle, shapeMode, type ShapeMode } from '../modulos/geocercas/utilidades/shape-mode';
import { validGeofenceColor } from '../modulos/geocercas/utilidades/geofence-appearance.utils';
import type { HistoryVisualization } from '../modulos/historial/tipos/history.types';
import type { TripRecord } from '../modulos/recorridos/tipos/trip.types';
import type { MobileLiveResult } from '../modulos/celulares/servicios/mobile-devices.service';
import { useClientGeofenceSync } from '../modulos/geocercas/hooks/useClientGeofenceSync';
import { usePlantGeofenceSync } from '../modulos/geocercas/hooks/usePlantGeofenceSync';
import { useGeocercasEnVivo } from '../modulos/geocercas/hooks/useGeocercasEnVivo';
import { useMapStyles } from '../modulos/geocercas/hooks/useMapStyles';
import { useGeofenceDraft } from '../modulos/geocercas/hooks/useGeofenceDraft';

interface AppStateValue {
  snapshot: FleetSnapshot | null;
  units: FleetUnit[];
  error: string | null;
  isRefreshing: boolean;
  hasLoaded: boolean;
  refresh: () => void;

  geofences: GeofenceRecord[];
  selectedGeofenceId: string | null;
  selectedGeofenceRecord: GeofenceRecord | null;
  geofence: Geofence | null;
  /** Cómo se edita la geocerca seleccionada (caja, círculo o libre). */
  geofenceMode: ShapeMode | null;
  handleGeofenceModeChange: (mode: ShapeMode) => void;
  placingShape: GeofenceShape | null;
  draftVertices: LatLng[];
  unitsInsideGeofence: number;
  geofenceArea: number;

  history: HistoryVisualization | null;
  setHistory: (value: HistoryVisualization | null) => void;
  showGpsGaps: boolean;
  setShowGpsGaps: (value: boolean) => void;
  activeTripsCount: number;
  setActiveTripsCount: (value: number) => void;
  selectedTrip: TripRecord | null;
  setSelectedTrip: (trip: TripRecord | null) => void;
  /** Estado del guardado de geocercas de clientes en el servidor. */
  clientGeofenceSync: ReturnType<typeof useClientGeofenceSync>;
  plantGeofenceSync: ReturnType<typeof usePlantGeofenceSync>;
  /** Estilos del mapa: color por categoría de ubicación (compartido por todos). */
  mapStyles: ReturnType<typeof useMapStyles>;
  /** Geocerca en edición: sus cambios solo se guardan con «Guardar cambios». */
  geofenceDraft: ReturnType<typeof useGeofenceDraft>;
  /** Ruta de un celular (y su camión) elegida en Rutas y recorridos. */
  phoneOverlay: MobileLiveResult | null;
  setPhoneOverlay: (value: MobileLiveResult | null) => void;

  mapRef: RefObject<FleetMapHandle>;
  selectedUnit: FleetUnit | null;
  setSelectedUnit: (unit: FleetUnit | null) => void;
  focusUnit: (unit: FleetUnit, options?: { popup?: boolean }) => void;
  fitAll: () => void;

  setSelectedGeofenceId: (id: string | null) => void;
  handlePickPoint: (point: LatLng) => void;
  handleDraftVertexMove: (index: number, point: LatLng) => void;
  handleFinishPolygon: () => void;
  handleCancelPlacement: () => void;
  handleUndoDraftVertex: () => void;
  handleGeofenceChange: (next: Geofence) => void;
  handleGeofenceRadiusChange: (radius: number | null | undefined) => void;
  /** asBox: un clic crea un rectángulo (caja) en lugar de un círculo. */
  handleStartGeofencePlacement: (shape: GeofenceShape, appearance?: GeofenceAppearance, asBox?: boolean) => void;
  handleGeofenceAppearanceChange: (appearance: GeofenceAppearance) => void;
  handleClearGeofence: () => void;
  /** Quita una ubicación de la web (si es del servidor, la sincronización la desactiva). */
  handleRemoveGeofence: (id: string) => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

const BOX_SIDE_CLIENT_M = 60;
const BOX_SIDE_ZONE_M = 100;

/** Datos de la geocerca nueva; sin color propio (null) toma el de su categoría. */
function placementRecord(appearance: GeofenceAppearance | null): Partial<GeofenceRecord> {
  if (!appearance) return {};
  const { color, ...rest } = appearance;
  return { ...rest, ...(color ? { color } : {}) };
}

function createGeofenceId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `geofence-${Date.now()}`;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { snapshot, units, error, isRefreshing, hasLoaded, refresh } =
    useFleet();
  const [geofences, setGeofences] = useState<GeofenceRecord[]>(() =>
    loadGeofences(),
  );
  const [selectedGeofenceId, setSelectedGeofenceId] = useState<string | null>(
    null,
  );
  // Borrador de la geocerca en edición (no se guarda hasta «Guardar cambios»)
  const geofenceDraft = useGeofenceDraft(geofences, setGeofences);
  const beginDraft = geofenceDraft.begin;
  const [placingShape, setPlacingShape] = useState<GeofenceShape | null>(null);
  const placementAppearanceRef = useRef<GeofenceAppearance | null>(null);
  const placementBoxRef = useRef(false);
  const [draftVertices, setDraftVertices] = useState<LatLng[]>([]);
  const [history, setHistory] = useState<HistoryVisualization | null>(null);
  const [showGpsGaps, setShowGpsGaps] = useState(true);
  const [activeTripsCount, setActiveTripsCount] = useState<number>(0);
  const [selectedTrip, setSelectedTrip] = useState<TripRecord | null>(null);
  const [phoneOverlay, setPhoneOverlay] = useState<MobileLiveResult | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<FleetUnit | null>(null);
  const mapRef = useRef<FleetMapHandle>(null);

  const selectedGeofenceRecord = useMemo(
    () => geofences.find((item) => item.id === selectedGeofenceId) ?? null,
    [geofences, selectedGeofenceId],
  );

  const geofence = useMemo(
    () => selectedGeofenceRecord?.geometry ?? null,
    [selectedGeofenceRecord],
  );
  /** Geocerca en la que se eligió «Libre» aunque hoy tenga forma de caja. */
  const [freeCornersId, setFreeCornersId] = useState<string | null>(null);
  const geofenceMode = geofence ? shapeMode(geofence, freeCornersId === selectedGeofenceId) : null;

  const focusUnit = useCallback((unit: FleetUnit, options?: { popup?: boolean }): void => {
    setSelectedUnit(unit);
    mapRef.current?.focusUnit(unit, options);
  }, []);

  const fitAll = useCallback((): void => {
    mapRef.current?.fitAll();
  }, []);

  const handlePickPoint = useCallback(
    (point: LatLng): void => {
      if (placingShape === 'circle') {
        const id = createGeofenceId();
        const isClient = placementAppearanceRef.current?.purpose === 'cliente';
        // Caja: cuadrado centrado en el clic (60 m de lado un cliente, 100 m una zona),
        // editable luego vértice por vértice. `half` es la distancia del centro a cada esquina.
        const half = (Math.SQRT2 / 2) * (isClient ? BOX_SIDE_CLIENT_M : BOX_SIDE_ZONE_M);
        const geometry: Geofence = placementBoxRef.current ? {
          shape: 'polygon',
          vertices: [315, 45, 135, 225].map((bearing) => destinationPoint(point, half, bearing)),
        } : {
          shape: 'circle',
          latitude: point.latitude,
          longitude: point.longitude,
          // Un cliente (bodega, tienda) ocupa mucho menos que una sede
          radius: placementAppearanceRef.current?.purpose === 'cliente'
            ? DEFAULT_CLIENT_GEOFENCE_RADIUS
            : DEFAULT_GEOFENCE_RADIUS,
        };

        setGeofences((current) => [
          ...current,
          {
            id,
            name: `Geocerca ${current.length + 1}`,
            ...placementRecord(placementAppearanceRef.current),
            geometry,
          },
        ]);
        beginDraft(id, true);
        setSelectedGeofenceId(id);
        setDraftVertices([]);
        setPlacingShape(null);
        return;
      }

      if (placingShape === 'polygon') {
        setDraftVertices((current) => [...current, point]);
      }
    },
    [placingShape, beginDraft],
  );

  const handleDraftVertexMove = useCallback(
    (index: number, point: LatLng): void => {
      setDraftVertices((current) =>
        current.map((vertex, vertexIndex) =>
          vertexIndex === index ? point : vertex,
        ),
      );
    },
    [],
  );

  const handleFinishPolygon = useCallback((): void => {
    if (draftVertices.length < MIN_POLYGON_VERTICES) {
      return;
    }

    const id = createGeofenceId();

    setGeofences((current) => [
      ...current,
      {
        id,
        name: `Geocerca ${current.length + 1}`,
        ...placementRecord(placementAppearanceRef.current),
        geometry: { shape: 'polygon', vertices: draftVertices },
      },
    ]);
    beginDraft(id, true);
    setSelectedGeofenceId(id);
    setDraftVertices([]);
    setPlacingShape(null);
  }, [draftVertices, beginDraft]);

  const handleCancelPlacement = useCallback((): void => {
    setPlacingShape(null);
    setDraftVertices([]);
  }, []);

  const handleUndoDraftVertex = useCallback((): void => {
    setDraftVertices((current) => current.slice(0, -1));
  }, []);

  const handleGeofenceChange = useCallback(
    (next: Geofence): void => {
      setGeofences((current) =>
        current.map((item) => {
          if (item.id !== selectedGeofenceId) return item;
          if (next.shape === 'circle') return { ...item, geometry: { ...next, radius: clampGeofenceRadius(next.radius) } };
          // Una caja sigue siendo un rectángulo aunque se mueva una sola esquina
          const { geometry } = item;
          const boxed = geometry.shape === 'polygon' && shapeMode(geometry, freeCornersId === item.id) === 'box';
          return { ...item, geometry: boxed ? { ...next, vertices: keepRectangle(geometry.vertices, next.vertices) } : next };
        }),
      );
    },
    [selectedGeofenceId, freeCornersId],
  );

  const handleGeofenceModeChange = useCallback((mode: ShapeMode): void => {
    setFreeCornersId(mode === 'free' ? selectedGeofenceId : null);
    setGeofences((current) => current.map((item) => (item.id === selectedGeofenceId
      ? { ...item, geometry: convertShape(item.geometry, mode) } : item)));
  }, [selectedGeofenceId]);

  const handleGeofenceRadiusChange = useCallback(
    (radius: number | null | undefined): void => {
      if (
        radius === null ||
        radius === undefined ||
        !Number.isFinite(radius)
      ) {
        return;
      }

      setGeofences((current) =>
        current.map((item) =>
          item.id === selectedGeofenceId && item.geometry.shape === 'circle'
            ? {
                ...item,
                geometry: {
                  ...item.geometry,
                  radius: clampGeofenceRadius(radius),
                },
              }
            : item,
        ),
      );
    },
    [selectedGeofenceId],
  );

  const handleStartGeofencePlacement = useCallback(
    (shape: GeofenceShape, appearance?: GeofenceAppearance, asBox = false): void => {
      // color null = automático (el de su categoría)
      if (appearance && (!appearance.name.trim() || (appearance.color !== null && !validGeofenceColor(appearance.color)))) return;
      placementBoxRef.current = asBox && shape === 'circle';
      placementAppearanceRef.current = appearance ? { ...appearance, name: appearance.name.trim() } : null;
      setDraftVertices([]);
      setPlacingShape(shape);
    },
    [],
  );

  const handleGeofenceAppearanceChange = useCallback((appearance: GeofenceAppearance): void => {
    if (!appearance.name.trim() || (appearance.color !== null && !validGeofenceColor(appearance.color))) return;
    setGeofences(current => current.map(item => item.id === selectedGeofenceId ? {
      ...item, name: appearance.name.trim(), color: appearance.color ?? undefined,
      purpose: item.sedeNombre ? 'sede' : appearance.purpose,
      clienteId: appearance.purpose === 'cliente' ? appearance.clienteId ?? null : null,
      otros: appearance.purpose === 'cliente' ? appearance.otros : [],
      address: item.sedeNombre ? undefined : appearance.address ?? null,
      place: item.sedeNombre ? undefined : appearance.place ?? null,
      classification: appearance.purpose === 'cliente' ? appearance.classification ?? null : null,
      erpClassification: appearance.purpose === 'cliente' ? appearance.erpClassification ?? null : null,
    } : item));
  }, [selectedGeofenceId]);

  const handleRemoveGeofence = useCallback((id: string): void => {
    setGeofences((current) => current.filter((item) => item.id !== id));
    setSelectedGeofenceId((current) => (current === id ? null : current));
  }, []);

  const handleClearGeofence = useCallback((): void => {
    setGeofences((current) =>
      current.filter((item) => item.id !== selectedGeofenceId),
    );
    setSelectedGeofenceId(null);
    setPlacingShape(null);
    setDraftVertices([]);
  }, [selectedGeofenceId]);

  useEffect(() => {
    saveGeofences(geofenceDraft.saved);
  }, [geofenceDraft.saved]);

  // Geocercas de clientes: se guardan en el servidor para los demás usuarios y los celulares
  const clientGeofenceSync = useClientGeofenceSync(geofences, setGeofences, geofenceDraft.id, geofenceDraft.rebase);
  // Geocercas de sede: se leen y guardan en dbo.GPS_Geocercas (salidas y retornos)
  const plantGeofenceSync = usePlantGeofenceSync(geofences, setGeofences, geofenceDraft.id, geofenceDraft.rebase);
  useGeocercasEnVivo(clientGeofenceSync, plantGeofenceSync, geofenceDraft);
  const mapStyles = useMapStyles();

  useEffect(() => {
    if (
      selectedGeofenceId &&
      geofences.some((item) => item.id === selectedGeofenceId)
    ) {
      return;
    }

    // Si la seleccionada se quitó, no se elige otra sola: la ficha decide cuál se edita
    if (selectedGeofenceId) setSelectedGeofenceId(null);
  }, [geofences, selectedGeofenceId]);

  useEffect(() => {
    if (!placingShape) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        handleCancelPlacement();
        return;
      }

      if (event.key !== 'Enter' || placingShape !== 'polygon') {
        return;
      }

      const target = event.target as HTMLElement | null;

      if (target?.tagName === 'INPUT') {
        return;
      }

      handleFinishPolygon();
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [placingShape, handleCancelPlacement, handleFinishPolygon]);

  const unitsInsideGeofence = useMemo(() => {
    if (!geofence) {
      return 0;
    }

    return units.filter((unit) => {
      const point: LatLng = {
        latitude: unit.latitud,
        longitude: unit.longitud,
      };

      if (geofence.shape === 'circle') {
        return (
          distanceMeters(
            {
              latitude: geofence.latitude,
              longitude: geofence.longitude,
            },
            point,
          ) <= geofence.radius
        );
      }

      return polygonContains(point, geofence.vertices);
    }).length;
  }, [geofence, units]);

  const geofenceArea = useMemo(
    () =>
      geofence?.shape === 'polygon'
        ? polygonAreaMeters(geofence.vertices)
        : 0,
    [geofence],
  );

  const value = useMemo<AppStateValue>(
    () => ({
      snapshot,
      units,
      error,
      isRefreshing,
      hasLoaded,
      refresh,
      geofences,
      selectedGeofenceId,
      selectedGeofenceRecord,
      geofence,
      geofenceMode,
      handleGeofenceModeChange,
      placingShape,
      draftVertices,
      unitsInsideGeofence,
      geofenceArea,
      history,
      setHistory,
      showGpsGaps,
      setShowGpsGaps,
      activeTripsCount,
      setActiveTripsCount,
      selectedTrip,
      setSelectedTrip,
      phoneOverlay,
      setPhoneOverlay,
      clientGeofenceSync,
      plantGeofenceSync,
      mapStyles,
      geofenceDraft,
      mapRef,
      selectedUnit,
      setSelectedUnit,
      focusUnit,
      fitAll,
      setSelectedGeofenceId,
      handlePickPoint,
      handleDraftVertexMove,
      handleFinishPolygon,
      handleCancelPlacement,
      handleUndoDraftVertex,
      handleGeofenceChange,
      handleGeofenceRadiusChange,
      handleStartGeofencePlacement,
      handleGeofenceAppearanceChange,
      handleClearGeofence,
      handleRemoveGeofence,
    }),
    [
      snapshot,
      units,
      error,
      isRefreshing,
      hasLoaded,
      refresh,
      geofences,
      selectedGeofenceId,
      selectedGeofenceRecord,
      geofence,
      geofenceMode,
      handleGeofenceModeChange,
      placingShape,
      draftVertices,
      unitsInsideGeofence,
      geofenceArea,
      history,
      showGpsGaps,
      activeTripsCount,
      selectedTrip,
      phoneOverlay,
      clientGeofenceSync,
      plantGeofenceSync,
      mapStyles,
      geofenceDraft,
      selectedUnit,
      focusUnit,
      fitAll,
      handlePickPoint,
      handleDraftVertexMove,
      handleFinishPolygon,
      handleCancelPlacement,
      handleUndoDraftVertex,
      handleGeofenceChange,
      handleGeofenceRadiusChange,
      handleStartGeofencePlacement,
      handleGeofenceAppearanceChange,
      handleClearGeofence,
      handleRemoveGeofence,
    ],
  );

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateValue {
  const context = useContext(AppStateContext);

  if (!context) {
    throw new Error('useAppState debe usarse dentro de AppStateProvider.');
  }

  return context;
}
