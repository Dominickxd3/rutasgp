import { DailyTripsPanel } from '../componentes/DailyTripsPanel';
import { useAppState } from '../../../contexto/AppStateContext';

export function TripsPage() {
  const { setHistory, setActiveTripsCount, setSelectedTrip, selectedTrip } =
    useAppState();

  return (
    <DailyTripsPanel
      liveEnabled
      onVisualization={setHistory}
      onActiveCountChange={setActiveTripsCount}
      onTripSelected={setSelectedTrip}
      selectedTrip={selectedTrip}
      isTab
    />
  );
}
