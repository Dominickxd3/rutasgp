import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAppState } from '../../../contexto/AppStateContext';
import type { FleetUnit } from '../../flota/tipos/fleet.types';
import type { TruckDay } from '../utilidades/truck-day.utils';

const plateKey = (plate: string) => plate.trim().toUpperCase();

/** Camión sin salidas ni movimientos en la fecha: su ficha igual se muestra, vacía. */
function emptyDay(unit: FleetUnit): TruckDay {
  return {
    plate: unit.placa.trim(), sedeName: null, trips: [], place: 'PLANTA', phase: 'EN_PLANTA',
    totalKm: 0, totalStops: 0, lastDeparture: null, lastReturn: null,
  };
}

interface Options {
  days: TruckDay[];
  visibleDays: TruckDay[];
  /** Placa del recorrido dibujado en el mapa. */
  tripPlate: string | undefined;
  clearTrip: () => void;
}

/**
 * Selección única de vehículo entre el mapa y el panel de recorridos: usa `selectedUnit`
 * del estado compartido. Clic en el mapa → se abre su ficha; clic en la ficha → se centra
 * y resalta su marcador. Solo una ficha abierta a la vez.
 */
export function useTruckSelection({ days, visibleDays, tripPlate, clearTrip }: Options) {
  const { units, selectedUnit, setSelectedUnit, focusUnit } = useAppState();
  const selectedKey = selectedUnit ? plateKey(selectedUnit.placa) : null;
  const tripKey = tripPlate ? plateKey(tripPlate) : null;
  const [openKey, setOpenKey] = useState<string | null>(selectedKey ?? tripKey);

  // Mapa → panel: el vehículo elegido abre su ficha (y deja de verse la ruta de otro camión)
  useEffect(() => {
    if (!selectedKey) return;
    setOpenKey(selectedKey);
    if (tripKey && tripKey !== selectedKey) clearTrip();
    requestAnimationFrame(() => document.querySelector(`[data-truck="${CSS.escape(selectedKey)}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia el vehículo elegido
  }, [selectedKey]);

  // El camión del recorrido dibujado queda abierto
  useEffect(() => {
    if (tripKey) setOpenKey(tripKey);
  }, [tripKey]);

  const unitByKey = useMemo(() => new Map(units.map((unit) => [plateKey(unit.placa), unit])), [units]);

  /** Panel → mapa: abrir una ficha centra su marcador; cerrarla limpia la selección. */
  const toggle = useCallback((plate: string) => {
    const key = plateKey(plate);
    if (openKey === key) {
      setOpenKey(null);
      setSelectedUnit(null);
      if (tripKey === key) clearTrip();
      return;
    }
    setOpenKey(key);
    if (tripKey && tripKey !== key) clearTrip();
    const unit = unitByKey.get(key);
    if (unit) focusUnit(unit, { popup: false });
    else setSelectedUnit(null);
  }, [openKey, tripKey, unitByKey, focusUnit, setSelectedUnit, clearTrip]);

  // La ficha abierta siempre se ve, aunque la búsqueda o el filtro la dejen fuera
  const listed = useMemo(() => {
    if (!openKey || visibleDays.some((day) => plateKey(day.plate) === openKey)) return visibleDays;
    const day = days.find((item) => plateKey(item.plate) === openKey);
    const unit = unitByKey.get(openKey);
    const pinned = day ?? (unit ? emptyDay(unit) : null);
    return pinned ? [pinned, ...visibleDays] : visibleDays;
  }, [openKey, visibleDays, days, unitByKey]);

  return {
    listed,
    isOpen: (plate: string) => plateKey(plate) === openKey,
    unitOf: (plate: string) => unitByKey.get(plateKey(plate)) ?? null,
    /** Sin salidas ni movimientos en la fecha: no se sabe si está en planta. */
    isUnknownDay: (plate: string) => !days.some((day) => plateKey(day.plate) === plateKey(plate)),
    toggle,
    center: (unit: FleetUnit) => focusUnit(unit, { popup: false }),
  };
}
