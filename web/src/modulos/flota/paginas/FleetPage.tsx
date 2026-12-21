import { useOutletContext } from 'react-router-dom';

import { FleetPanel } from '../componentes/FleetPanel';
import { useAppState } from '../../../contexto/AppStateContext';
import { useUnitPlaces } from '../hooks/useUnitPlaces';
import type { FleetFilter } from '../tipos/fleet.types';

interface FleetLayoutContext {
  fleetFilter: FleetFilter;
  setFleetFilter: (filter: FleetFilter) => void;
}

export function FleetPage() {
  const { units, isRefreshing, hasLoaded, focusUnit, selectedUnit, setSelectedUnit } = useAppState();
  const { fleetFilter, setFleetFilter } = useOutletContext<FleetLayoutContext>();
  const places = useUnitPlaces();

  return (
    <FleetPanel
      units={units}
      places={places}
      loading={isRefreshing && !hasLoaded}
      // Desde la lista, la ficha va en el panel: el mapa solo se centra en el vehículo
      onFocus={(unit) => focusUnit(unit, { popup: false })}
      selectedUnit={selectedUnit}
      onCloseUnit={() => setSelectedUnit(null)}
      filter={fleetFilter}
      onFilterChange={setFleetFilter}
    />
  );
}
