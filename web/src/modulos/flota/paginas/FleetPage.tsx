import { useOutletContext } from 'react-router-dom';

import { FleetPanel } from '../componentes/FleetPanel';
import { useAppState } from '../../../contexto/AppStateContext';
import type { FleetFilter } from '../tipos/fleet.types';

interface FleetLayoutContext {
  fleetFilter: FleetFilter;
  setFleetFilter: (filter: FleetFilter) => void;
}

export function FleetPage() {
  const { units, isRefreshing, hasLoaded, focusUnit, selectedUnit } = useAppState();
  const { fleetFilter, setFleetFilter } = useOutletContext<FleetLayoutContext>();

  return (
    <FleetPanel
      units={units}
      loading={isRefreshing && !hasLoaded}
      onFocus={focusUnit}
      selectedUnitId={selectedUnit?.idUnidad}
      filter={fleetFilter}
      onFilterChange={setFleetFilter}
    />
  );
}
