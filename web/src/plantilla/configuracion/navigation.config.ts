import type { NavSection, NavigationCounts } from '../tipos/navigation.types';

export function createNavigation(
  counts: NavigationCounts,
  isAdmin: boolean,
): NavSection[] {
  return [
    {
      key: 'monitoreo',
      label: 'Monitoreo',
      items: [
        { path: '/monitoreo/flota', label: 'En vivo', icon: 'pi pi-map' },
        { path: '/monitoreo/recorridos', label: 'Rutas y recorridos', icon: 'pi pi-directions',
          badge: counts.activeTrips || undefined },
      ],
    },
    {
      key: 'distribucion',
      label: 'Distribución',
      items: [
        { path: '/distribucion/asignacion', label: 'Asignación de pedidos', icon: 'pi pi-truck' },
        { path: '/distribucion/despacho', label: 'Despacho', icon: 'pi pi-clock' },
        { path: '/distribucion/trasbordos', label: 'Trasbordos', icon: 'pi pi-arrow-right-arrow-left' },
        // Firmas y fotos de los clientes: el servidor solo las entrega a administradores
        ...(isAdmin ? [{ path: '/distribucion/entregas', label: 'Entregas', icon: 'pi pi-box' }] : []),
      ],
    },
    {
      key: 'gestion',
      label: 'Gestión',
      items: [
        // Muestran DNI, firmas y permisos: el servidor solo los entrega a administradores
        ...(isAdmin ? [{ path: '/monitoreo/checklist', label: 'Checklist', icon: 'pi pi-check-square' }] : []),
        { path: '/monitoreo/celulares', label: 'Celulares GPS', icon: 'pi pi-mobile' },
        ...(isAdmin ? [{ path: '/monitoreo/accesos', label: 'Gestión de accesos', icon: 'pi pi-id-card',
          badge: counts.pendingAccess || undefined }] : []),
        ...(isAdmin ? [{ path: '/monitoreo/mapas', label: 'Consumo de mapas', icon: 'pi pi-gauge' }] : []),
        { path: '/monitoreo/geocercas', label: 'Geocercas', icon: 'pi pi-map-marker' },
      ],
    },
  ];
}
