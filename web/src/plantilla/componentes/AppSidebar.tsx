import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Tooltip } from 'primereact/tooltip';
import type { NavSection } from '../tipos/navigation.types';
import { isRouteActive } from '../utilidades/navigation.utils';
import { useSession } from '../../modulos/acceso/contexto/SessionContext';
import type { SessionUser } from '../../modulos/acceso/tipos/session.types';
import { NotificationBell } from '../../modulos/notificaciones/componentes/NotificationBell';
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

  const { user } = useSession();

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

  const brand = (
    <>
      <img src="/logo_gp_icono.png" alt="" width={40} height={40} className="sidebar-brand__logo" />
      {!collapsed && (
        <span className="sidebar-brand__info">
          <strong className="sidebar-brand__name">Distribución de rutas</strong>
          <span className="sidebar-brand__tag">Grupo Pecuario</span>
        </span>
      )}
    </>
  );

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
      {collapsed && <Tooltip target=".app-sidebar [data-pr-tooltip]" position="right" className="sidebar-tooltip" />}
      <div className="sidebar-brand">
        {/* Como en Boletas: el logo contrae y expande el menú */}
        {onToggleCollapse ? (
          <button
            type="button"
            className="sidebar-brand__toggle"
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
            data-pr-tooltip={collapsed ? 'Expandir menú' : undefined}
          >
            {brand}
          </button>
        ) : <div className="sidebar-brand__toggle">{brand}</div>}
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
                    data-pr-tooltip={tooltip}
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

      {user && <SidebarAccount user={user} collapsed={collapsed} onOpenNotifications={onClose} />}
    </aside>
  );
}

/** Persona que inició sesión, con su menú, y la campana de notificaciones al lado. */
function SidebarAccount({ user, collapsed, onOpenNotifications }: {
  user: SessionUser; collapsed: boolean;
  /** En el celular cierra el menú, para que se vea el panel de avisos. */
  onOpenNotifications?: () => void;
}) {
  const { profile, connectionTime, sessionStartTime, saveProfile, logout } = useUserProfile(user);
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="sidebar-footer">
        <SidebarUserProfile
          profile={profile}
          collapsed={collapsed}
          onOpenProfile={() => setOpen(true)}
          onLogout={logout}
        />
        <span className="sidebar-footer__bell" onClick={onOpenNotifications}><NotificationBell /></span>
      </div>
      <UserProfileModal
        visible={open}
        onHide={() => setOpen(false)}
        profile={profile}
        connectionTime={connectionTime}
        sessionStartTime={sessionStartTime}
        onSave={saveProfile}
        onLogout={logout}
      />
    </>
  );
}
