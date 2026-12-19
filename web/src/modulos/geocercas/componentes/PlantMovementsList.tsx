import { useEffect, useMemo, useState } from 'react';

import { fetchPlantMovements } from '../servicios/plant-movements.service';
import type { PlantMovement } from '../tipos/plant-movement.types';
import {
  departureLabel, momentLabel, placeLabel, sortMovements, staleLabel, timeOutside,
} from '../utilidades/plant-movement.utils';

const REFRESH_MS = 30_000;
const DAY_MS = 86_400_000;
type Filter = 'outside' | 'plant' | 'all';

/** Cuándo salió de planta y volvió cada camión y celular en el día elegido. */
export function PlantMovementsList({ date, search }: { date: string; search: string }) {
  const [movements, setMovements] = useState<PlantMovement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [now, setNow] = useState(() => Date.now());

  const start = Date.parse(`${date}T00:00:00-05:00`);
  const isToday = now >= start && now < start + DAY_MS;

  useEffect(() => {
    setMovements(null);
    setError(null);
    if (Number.isNaN(start) || start > Date.now()) {
      setMovements([]);
      return;
    }
    const controller = new AbortController();
    const load = async () => {
      try {
        const end = Math.min(Date.now(), start + DAY_MS - 1);
        const rows = await fetchPlantMovements(new Date(start), new Date(end), controller.signal);
        setMovements(rows);
        setNow(Date.now());
        setError(null);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudo conectar con la API.');
      }
    };
    void load();
    const timer = Date.now() < start + DAY_MS ? window.setInterval(() => void load(), REFRESH_MS) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [start]);

  const found = useMemo(() => {
    const query = search.trim().toLowerCase();
    return sortMovements(movements ?? []).filter((item) =>
      [item.plate, item.model, item.assignedPlate].some((text) => text?.toLowerCase().includes(query)));
  }, [movements, search]);
  const outside = found.filter((item) => item.place === 'RUTA');
  const inPlant = found.filter((item) => item.place !== 'RUTA');
  const visible = filter === 'outside' ? outside : filter === 'plant' ? inPlant : found;

  const tabs: Array<[Filter, string, number]> = [
    ['all', 'Todos', found.length],
    ['outside', isToday ? 'Fuera' : 'No volvieron', outside.length],
    ['plant', 'En planta', inPlant.length],
  ];

  return (
    <>
      <div className="daily-trips-tabs" role="tablist" aria-label="Filtrar por ubicación">
        {tabs.map(([value, label, count]) => (
          <button key={value} type="button" role="tab" aria-selected={filter === value}
            className={`trips-tab ${filter === value ? 'is-active' : ''}`} onClick={() => setFilter(value)}>
            {label} <span className="tab-badge">{count}</span>
          </button>
        ))}
      </div>

      {error && <div className="trips-error-banner" role="alert">{error}</div>}
      {!movements && !error && (
        <div className="trips-empty-message" role="status">
          <i className="pi pi-spin pi-spinner" aria-hidden="true" /> <span>Calculando salidas de planta…</span>
        </div>
      )}
      {movements && visible.length === 0 && (
        <div className="trips-empty-message">
          <i className="pi pi-info-circle" aria-hidden="true" />
          <span>No hay camiones ni celulares que coincidan.</span>
        </div>
      )}

      <ul className="plant-movements">
        {visible.map((item) => {
          const stale = isToday ? staleLabel(item, now) : null;
          const phone = item.kind === 'CELULAR';
          return (
            <li key={`${item.sedeId}-${item.vehicleId}`} className="plant-movement">
              <div className="plant-movement__head">
                <i className={`pi ${phone ? 'pi-mobile' : 'pi-truck'}`} aria-hidden="true" />
                <strong title={phone ? `${item.model ?? 'Celular'} (${item.plate})` : item.plate}>
                  {phone ? item.model ?? item.plate : item.plate}
                </strong>
                <span className={`plant-movement__place plant-movement__place--${item.place.toLowerCase()}`}>
                  {placeLabel(item, isToday)}
                </span>
              </div>
              {phone && (
                <p className="plant-movement__note">
                  {item.assignedPlate ? `Celular asignado a ${item.assignedPlate}` : 'Celular sin asignar'}
                </p>
              )}
              {item.trips.length === 0 ? (
                <p className="plant-movement__note">
                  {item.place === 'RUTA' ? 'Su primera señal ya fue fuera de planta' : 'No salió de planta'}
                </p>
              ) : (
                <ol className="plant-movement__trips">
                  {item.trips.map((trip) => (
                    <li key={trip.departure?.at ?? trip.return?.at}>
                      <span><i className="pi pi-sign-out" aria-hidden="true" /> {departureLabel(trip)}</span>
                      <span>
                        {trip.return && <><i className="pi pi-sign-in" aria-hidden="true" /> Volvió {momentLabel(trip.return)}</>}
                      </span>
                      <span className="plant-movement__time">{timeOutside(trip)}</span>
                    </li>
                  ))}
                </ol>
              )}
              {stale && (
                <p className="plant-movement__stale">
                  <i className="pi pi-info-circle" aria-hidden="true" /> {stale}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
