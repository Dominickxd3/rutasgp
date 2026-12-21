import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { NavSection } from '../tipos/navigation.types';
import { isRouteActive } from '../utilidades/navigation.utils';
import { useUserProfile } from '../hooks/useUserProfile';
import { SidebarUserProfile } from './SidebarUserProfile';
import { UserProfileModal } from './UserProfileModal';

interface AppSidebarProps {
  sections: NavSection[];
  warning?: string | null;
  collapsed: boolean;
  isRefreshing?: boolean;
  error?: string | null;
  panelOpen?: boolean;
  onTogglePanel?: () => void;
  onToggleCollapse?: () => void;
  onClose?: () => void;
  onNavigate?: () => void;
  className?: string;
}

export function AppSidebar({
  sections,
  warning,
  collapsed,
  isRefreshing: _isRefreshing,
  error: _error,
  panelOpen = true,
  onTogglePanel,
  onToggleCollapse,
  onClose,
  onNavigate,
  className,
}: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const { profile, connectionTime, sessionStartTime, saveProfile, logout } =
    useUserProfile();
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const handleItemClick = (
    event: React.MouseEvent,
    path: string,
    onClick?: () => void,
  ) => {
    event.preventDefault();
    if (onClick) {
      onClick();
      onNavigate?.();
      return;
    }

    const isActive = isRouteActive(location.pathname, path);
    if (isActive) {
      // Si la opción ya está seleccionada, hacer clic oculta o muestra el panel de información
      onTogglePanel?.();
    } else {
      // Si cambiamos a otra opción, navegar y asegurar que el panel esté visible
      navigate(path);
      if (!panelOpen) {
        onTogglePanel?.();
      }
    }
    onNavigate?.();
  };

  return (
    <aside
      className={[
        'app-sidebar',
        collapsed ? 'is-collapsed' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label="Navegación principal"
    >
      <div className="sidebar-brand">
        {onToggleCollapse && (
          <button
            type="button"
            className="sidebar-icon-btn"
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expandir menú' : 'Contraer menú'}
            aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
          >
            <i className="pi pi-bars" aria-hidden="true" />
          </button>
        )}
        {!collapsed && (
          <div className="sidebar-brand__info">
            <strong className="sidebar-brand__name">Grupo Pecuario</strong>
            <span className="sidebar-brand__tag">Distribución de rutas</span>
          </div>
        )}
        {onClose && (
          <button
            type="button"
            className="sidebar-icon-btn sidebar-icon-btn--end"
            aria-label="Cerrar menú"
            onClick={onClose}
          >
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Warning banner if any */}
      {warning && !collapsed && (
        <div className="sidebar-warning-banner" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden="true" />
          <span>{warning}</span>
        </div>
      )}

      {/* Navigation List */}
      <nav className="sidebar-nav" aria-label="Módulos del sistema">
        {sections.map((section) => (
            <div key={section.key} className="sidebar-nav__group" role="group" aria-label={section.label}>
              {!collapsed && (
                <div className="sidebar-nav__section-title" aria-hidden="true">
                  {section.label}
                </div>
              )}
              {section.items.map((item) => {
                const isActive =
                  !item.onClick && isRouteActive(location.pathname, item.path);

                const tooltip = collapsed
                  ? isActive
                    ? panelOpen
                      ? `Ocultar ${item.label}`
                      : `Mostrar ${item.label}`
                    : item.label
                  : undefined;

                return (
                  <a
                    key={item.key ?? item.path}
                    href={item.path}
                    className={[
                      'sidebar-nav__item',
                      isActive ? 'is-active' : '',
                      collapsed ? 'is-collapsed-item' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    title={tooltip}
                    aria-label={collapsed ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => handleItemClick(e, item.path, item.onClick)}
                  >
                    <i
                      className={`${item.icon} sidebar-nav__icon`}
                      aria-hidden="true"
                    />
                    {!collapsed && (
                      <span className="sidebar-nav__label">{item.label}</span>
                    )}
                    {!collapsed && item.badge !== undefined && (
                      <span className="sidebar-nav__badge">{item.badge}</span>
                    )}
                    {collapsed && item.badge !== undefined && (
                      <span className="sidebar-nav__collapsed-dot" />
                    )}
                  </a>
                );
              })}
            </div>
        ))}
      </nav>

      {/* Sidebar Footer: User Profile Widget with Photo, Role & Connection Time */}
      <div className="sidebar-footer">
        <SidebarUserProfile
          profile={profile}
          connectionTime={connectionTime}
          collapsed={collapsed}
          onClick={() => setProfileModalOpen(true)}
        />
      </div>

      {/* User Profile & Configuration Modal (Photo, Email, Phone for Telegram, Logout) */}
      <UserProfileModal
        visible={profileModalOpen}
        onHide={() => setProfileModalOpen(false)}
        profile={profile}
        connectionTime={connectionTime}
        sessionStartTime={sessionStartTime}
        onSave={saveProfile}
        onLogout={logout}
      />
    </aside>
  );
}
