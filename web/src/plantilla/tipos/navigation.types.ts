export interface NavItem {
  key?: string;
  path: string;
  label: string;
  icon: string;
  badge?: number | string;
  onClick?: () => void;
}

export interface NavSection {
  key: string;
  label: string;
  items: NavItem[];
}

export interface NavigationCounts {
  units: number;
  activeTrips: number;
  /** Cuentas que esperan aprobación para entrar a la app. */
  pendingAccess: number;
}
