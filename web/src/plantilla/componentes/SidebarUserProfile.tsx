import { useEffect, useId, useRef, useState } from 'react';

import { askConfirmation, notifyError } from '../../compartido/alertas/alerts.store';
import { firstName } from '../../modulos/acceso/utilidades/person-name';
import type { UserProfile } from '../tipos/user-profile.types';

interface SidebarUserProfileProps {
  profile: UserProfile;
  collapsed: boolean;
  onOpenProfile: () => void;
  onLogout: () => Promise<void>;
}

const GAP = 8;

/** Persona que inició sesión. Al tocarla se abre su menú: al costado en escritorio, hacia arriba en celular. */
export function SidebarUserProfile({ profile, collapsed, onOpenProfile, onLogout }: SidebarUserProfileProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const initials = (profile.name || 'U').split(' ').filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('');

  const place = () => {
    const box = button.current?.getBoundingClientRect();
    if (!box || !menu.current) return;
    // Al costado de toda la barra: así no tapa la campana
    const edge = button.current?.closest('.app-sidebar')?.getBoundingClientRect().right ?? box.right;
    const mobile = window.matchMedia('(max-width: 900px)').matches;
    Object.assign(menu.current.style, mobile
      ? { left: `${box.left}px`, width: `${box.width}px`, bottom: `${window.innerHeight - box.top + GAP}px` }
      : { left: `${edge + GAP}px`, width: '', bottom: `${window.innerHeight - box.bottom}px` });
  };
  useEffect(() => {
    const node = menu.current;
    // React 18 no conoce los eventos de `popover`
    const toggle = (event: Event) => {
      const opening = (event as ToggleEvent).newState === 'open';
      if (opening) place();
      setOpen(opening);
    };
    const close = () => { if (node?.matches(':popover-open')) node.hidePopover(); };
    node?.addEventListener('beforetoggle', toggle);
    window.addEventListener('resize', close);
    return () => { node?.removeEventListener('beforetoggle', toggle); window.removeEventListener('resize', close); };
  }, []);
  const leave = async () => {
    menu.current?.hidePopover();
    if (!(await askConfirmation({ title: '¿Cerrar sesión?', text: 'Tendrás que volver a ingresar para ver la flota.',
      confirmLabel: 'Sí, salir' }))) return;
    setLeaving(true);
    try {
      await onLogout();
    } catch {
      notifyError('No se pudo cerrar la sesión', 'Revisa tu conexión e intenta de nuevo.');
      setLeaving(false);
    }
  };

  return (
    <>
      <button ref={button} type="button" className={collapsed ? 'sidebar-user-profile-collapsed' : 'sidebar-user-profile-card'}
        {...{ popovertarget: id }} aria-expanded={open} aria-label={`Menú de ${profile.name}, ${profile.role}`}
        data-pr-tooltip={collapsed && !open ? `${profile.name} · ${profile.role}` : undefined}>
        <span className="sidebar-user-avatar-box">
          {profile.avatarUrl
            ? <img src={profile.avatarUrl} alt="" className="sidebar-user-avatar-img" />
            : <span className="sidebar-user-avatar-initials">{initials}</span>}
        </span>
        {!collapsed && (
          <>
            <span className="sidebar-user-details">
              <strong className="sidebar-user-name" title={profile.name}>{firstName(profile.name)}</strong>
              <span className="sidebar-user-role">{profile.role}</span>
            </span>
            <i className="pi pi-chevron-right sidebar-user-chevron" aria-hidden="true" />
          </>
        )}
      </button>

      {/* `popover`: queda sobre todo y se cierra con Esc o al tocar fuera, sin código propio */}
      <div ref={menu} id={id} className="sidebar-user-menu" {...{ popover: 'auto' }}>
        <button type="button" onClick={() => { menu.current?.hidePopover(); onOpenProfile(); }}>
          <i className="pi pi-user" aria-hidden="true" /> Mi perfil
        </button>
        <hr />
        <button type="button" className="is-danger" disabled={leaving} onClick={() => void leave()}>
          <i className="pi pi-sign-out" aria-hidden="true" /> {leaving ? 'Cerrando…' : 'Cerrar sesión'}
        </button>
      </div>
    </>
  );
}
