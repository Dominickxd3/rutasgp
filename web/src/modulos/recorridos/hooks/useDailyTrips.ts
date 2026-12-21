import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchDailyTrips,
  fetchTripsAudit,
  triggerConsolidation,
} from '../servicios/trips.service';
import { isPhonePlate } from '../../celulares/utilidades/phone-comparison.utils';
import { fetchHistoryPositions } from '../../historial/servicios/history.service';
import type { HistoryStop } from '../../historial/tipos/history.types';
import type { TripRecord, TripsAuditReport } from '../tipos/trip.types';
import type { DailyTripsPanelProps } from '../tipos/daily-trips-panel.types';

/** Solo camiones: el recorrido de los celulares se compara en su propia pestaña. */
async function fetchTruckTrips(date: string): Promise<TripRecord[]> {
  return (await fetchDailyTrips({ date })).filter((trip) => !isPhonePlate(trip.placa));
}

export function useDailyTrips({
  onVisualization,
  onActiveCountChange,
  onTripSelected,
  selectedTrip,
  liveEnabled = true,
}: Omit<DailyTripsPanelProps, 'isTab'>) {
  const today = useMemo(() => new Date().toLocaleDateString('en-CA'), []);
  const [open, setOpen] = useState(true);
  const [date, setDate] = useState(today);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [audit, setAudit] = useState<TripsAuditReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [consolidating, setConsolidating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<number | null>(
    selectedTrip?.idRecorrido ?? null,
  );
  const [loadingTripId, setLoadingTripId] = useState<number | null>(null);
  const [liveUpdating, setLiveUpdating] = useState(false);
  /** Recorrido ya dibujado con el trazado rápido, a la espera del ajuste a calles. */
  const [roadsTripId, setRoadsTripId] = useState<number | null>(null);
  const liveRequestRef = useRef(false);
  const routeRequestRef = useRef(0);
  const [lastRouteUpdate, setLastRouteUpdate] = useState<string | null>(null);
  /** Paradas del recorrido dibujado en el mapa, para listarlas en su tarjeta. */
  const [selectedStops, setSelectedStops] = useState<HistoryStop[] | null>(null);

  // Mantener sincronizado si la selección se cancela desde el mapa
  useEffect(() => {
    setSelectedTripId(selectedTrip?.idRecorrido ?? null);
    if (!selectedTrip) {
      setSelectedStops(null);
      routeRequestRef.current += 1; // una ruta aún cargando ya no debe dibujarse
      liveRequestRef.current = false;
      setLoadingTripId(null);
      setLiveUpdating(false);
    }
  }, [selectedTrip]);

  const loadTrips = async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchTruckTrips(targetDate);
      setTrips(items);
      try {
        setAudit(await fetchTripsAudit());
      } catch {
        setAudit(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error cargando recorridos.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTrips(date);
  }, [date]);

  const stats = useMemo(() => {
    const total = trips.length;
    const active = trips.filter((t) => t.estado === 'EN_CURSO').length;
    const finished = trips.filter(
      (t) => t.estado === 'FINALIZADO' || t.estado === 'OBSERVADO',
    ).length;
    const totalKm =
      trips.reduce((sum, t) => sum + (t.distanciaObservadaM ?? 0), 0) / 1000;
    const totalStops = trips.reduce((sum, t) => sum + t.cantidadParadas, 0);
    return { total, active, finished, totalKm: totalKm.toFixed(1), totalStops };
  }, [trips]);

  // La ficha del mapa debe mostrar las mismas métricas que la lista recién actualizada
  useEffect(() => {
    if (!selectedTrip) return;
    const fresh = trips.find((trip) => trip.idRecorrido === selectedTrip.idRecorrido);
    if (fresh && fresh !== selectedTrip) onTripSelected?.(fresh);
  }, [trips, selectedTrip, onTripSelected]);

  useEffect(() => {
    onActiveCountChange?.(stats.active);
  }, [stats.active, onActiveCountChange]);

  const handleConsolidate = async () => {
    setConsolidating(true);
    try {
      await triggerConsolidation();
      await loadTrips(date);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error durante consolidación.',
      );
    } finally {
      setConsolidating(false);
    }
  };

  // Descarta la respuesta en curso: ya no corresponde a lo que se ve en pantalla
  const cancelRouteRequest = useCallback(() => {
    routeRequestRef.current += 1;
    liveRequestRef.current = false;
    setRoadsTripId(null);
  }, []);
  useEffect(() => cancelRouteRequest, [cancelRouteRequest]);

  const loadTripOnMap = useCallback(
    async (trip: TripRecord, silent = false) => {
      // Una actualización automática espera su turno; una elección del usuario manda
      if (silent && liveRequestRef.current) return;
      const request = ++routeRequestRef.current;
      const isCurrent = () => request === routeRequestRef.current;
      liveRequestRef.current = true;
      if (!silent) {
        setSelectedTripId(trip.idRecorrido);
        setLoadingTripId(trip.idRecorrido);
      } else {
        setLiveUpdating(true);
      }
      setError(null);
      try {
        const from = new Date(trip.fechaInicioUtc);
        const to = trip.fechaFinUtc ? new Date(trip.fechaFinUtc) : new Date();
        const full = fetchHistoryPositions(trip.idVehiculo, from, to);
        let fullArrived = false;
        if (!silent) {
          // Dos consultas a la vez: la rápida (sin ajuste a calles) dibuja en menos de un
          // segundo; la completa la reemplaza al llegar. Si la completa ya estaba
          // preparada en la API, llega primero y la rápida se ignora.
          void fetchHistoryPositions(trip.idVehiculo, from, to, undefined, false)
            .then((quick) => {
              if (fullArrived || !isCurrent() || !quick.points.length) return;
              onVisualization({ result: quick, visiblePoints: quick.points.length });
              setSelectedStops(quick.stops);
              setLoadingTripId(null);
              setRoadsTripId(trip.idRecorrido);
            })
            .catch(() => {}); // la completa informa del error
        }
        let result;
        try {
          result = await full;
        } finally {
          fullArrived = true;
          if (isCurrent()) setRoadsTripId(null);
        }
        if (!isCurrent()) return;
        if (!result.points.length)
          throw new Error(
            'Sin nuevas posiciones disponibles; se conserva el último trazado.',
          );
        onVisualization({ result, visiblePoints: result.points.length });
        setSelectedStops(result.stops);
        setLastRouteUpdate(new Date().toLocaleTimeString('es-PE'));
      } catch (err) {
        if (!isCurrent()) return;
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo actualizar; se conserva el último trazado.',
        );
      } finally {
        if (isCurrent()) {
          liveRequestRef.current = false;
          setLoadingTripId(null);
          setLiveUpdating(false);
        }
      }
    },
    [onVisualization],
  );

  const handleSelectTrip = async (trip: TripRecord) => {
    // Si se hace clic en el mismo recorrido que ya está activo, se deselecciona
    if (selectedTripId === trip.idRecorrido) {
      cancelRouteRequest();
      setLoadingTripId(null);
      setLiveUpdating(false);
      setSelectedTripId(null);
      setSelectedStops(null);
      onTripSelected?.(null);
      onVisualization(null);
      return;
    }
    setSelectedTripId(trip.idRecorrido);
    setSelectedStops(null);
    onTripSelected?.(trip);
    onVisualization(null); // no dejar la ruta del camión anterior mientras carga
    await loadTripOnMap(trip);
  };

  // Actualizar automáticamente la traza cada 15 segundos si el recorrido está EN_CURSO
  useEffect(() => {
    const selected = trips.find((trip) => trip.idRecorrido === selectedTripId);
    if (!liveEnabled || !selected || selected.estado !== 'EN_CURSO') return;

    const timer = window.setInterval(() => {
      void loadTripOnMap(selected, true);
    }, 15_000);

    return () => window.clearInterval(timer);
  }, [trips, selectedTripId, loadTripOnMap, liveEnabled]);

  // Actualizar la lista de recorridos en vivo periódicamente para mantener métricas al día
  useEffect(() => {
    if (!liveEnabled || stats.active === 0) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchTruckTrips(date).then((items) => setTrips(items)).catch(() => {});
      }
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [liveEnabled, stats.active, date]);

  return {
    open,
    setOpen,
    date,
    setDate,
    trips,
    audit,
    loading,
    consolidating,
    error,
    selectedTripId,
    loadingTripId,
    roadsTripId,
    liveUpdating,
    lastRouteUpdate,
    selectedStops,
    stats,
    handleConsolidate,
    handleSelectTrip,
  };
}
