import { HistoryPanel } from '../componentes/HistoryPanel';
import { useAppState } from '../../../contexto/AppStateContext';

export function HistoryPage() {
  const { geofences, setHistory } = useAppState();

  return (
    <HistoryPanel onVisualization={setHistory} geofences={geofences} isTab />
  );
}
