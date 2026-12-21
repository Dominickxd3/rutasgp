import type { NavSection, NavigationCounts } from '../tipos/navigation.types';

export function createNavigation(
  counts: NavigationCounts,
  onOpenKpis?: () => void,
): NavSection[] {
  return [
    {
      key: 'monitoreo',
      label: 'Monitoreo',
      items: [
        { path: '/monitoreo/flota', label: 'En vivo', icon: 'pi pi-map' },
        { path: '/monitoreo/recorridos', label: 'Rutas y recorridos', icon: 'pi pi-directions',
          badge: counts.activeTrips || undefined },
        { path: '/monitoreo/historial', label: 'Historial', icon: 'pi pi-history' },
        { key: 'kpis', path: '#kpis', label: 'Indicadores', icon: 'pi pi-chart-bar', onClick: onOpenKpis },
      ],
    },
    {
      key: 'distribucion',
      label: 'Distribución',
      items: [
        { path: '/distribucion/pedidos', label: 'Pedidos', icon: 'pi pi-box' },
        { path: '/distribucion/asignacion', label: 'Asignación de pedidos', icon: 'pi pi-truck' },
      ],
    },
    {
      key: 'gestion',
      label: 'Gestión',
      items: [
        { path: '/monitoreo/celulares', label: 'Celulares GPS', icon: 'pi pi-mobile' },
        { path: '/monitoreo/geocercas', label: 'Geocercas', icon: 'pi pi-map-marker' },
      ],
    },
  ];
}
