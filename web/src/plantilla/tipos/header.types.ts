import type { FleetSnapshot } from '../../modulos/flota/tipos/fleet.types';

export interface AppHeaderProps {
  snapshot: FleetSnapshot | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  onMenuClick?: () => void;
}
