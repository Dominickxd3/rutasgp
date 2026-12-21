import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMediaQuery } from '../../hooks/useMediaQuery';

const COLLAPSED_KEY = 'gp.sidebar.angosto';

function readCollapsed(): boolean {
  // Angosto por defecto; se recuerda lo que cada persona elija
  try { return localStorage.getItem(COLLAPSED_KEY) !== '0'; } catch { return true; }
}

export function useSidebarLayout() {
  const isDesktop = !useMediaQuery('(max-width: 900px)');
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    try { localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }, [collapsed]);
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname, isDesktop]);
  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);
  return { isDesktop, collapsed, setCollapsed, mobileOpen, setMobileOpen };
}
