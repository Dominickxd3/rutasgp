import { useCallback, useEffect, useMemo, useState } from 'react';

import { SESSION_START_KEY, useSession } from '../../modulos/acceso/contexto/SessionContext';
import type { SessionUser } from '../../modulos/acceso/tipos/session.types';
import { displayName } from '../../modulos/acceso/utilidades/person-name';
import type { UserProfile } from '../tipos/user-profile.types';

const STORAGE_KEY = 'gp_user_profile';

function getOrInitSessionStart(): number {
  try {
    const existing = sessionStorage.getItem(SESSION_START_KEY);
    if (existing) {
      const parsed = Number(existing);
      if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    }
    const now = Date.now();
    sessionStorage.setItem(SESSION_START_KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

/** Datos de contacto que la persona guarda en este navegador. El nombre y el rol salen de la sesión. */
type StoredProfile = Pick<UserProfile, 'email' | 'phone' | 'telegramUser' | 'avatarUrl'>;

const storageKey = (user: SessionUser) => `${STORAGE_KEY}:${user.username}`;

function loadStoredProfile(user: SessionUser): Partial<StoredProfile> {
  try {
    return JSON.parse(localStorage.getItem(storageKey(user)) ?? '{}') as Partial<StoredProfile>;
  } catch {
    return {};
  }
}

export function formatConnectionDuration(startTimeMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - startTimeMs) / 1000));
  const diffMinutes = Math.floor(diffSec / 60);

  if (diffMinutes < 1) return 'Hace un momento';
  if (diffMinutes < 60) return `${diffMinutes} min`;

  const hours = Math.floor(diffMinutes / 60);
  const remainingMin = diffMinutes % 60;
  return remainingMin > 0 ? `${hours}h ${remainingMin}m` : `${hours}h`;
}

export function useUserProfile(user: SessionUser) {
  const { signOut } = useSession();
  const [sessionStartTime] = useState<number>(() => getOrInitSessionStart());
  const [stored, setStored] = useState(() => loadStoredProfile(user));
  const [connectionTime, setConnectionTime] = useState<string>(() =>
    formatConnectionDuration(sessionStartTime),
  );

  useEffect(() => {
    const interval = window.setInterval(
      () => setConnectionTime(formatConnectionDuration(sessionStartTime)), 30_000);
    return () => window.clearInterval(interval);
  }, [sessionStartTime]);

  const profile = useMemo<UserProfile>(() => ({
    email: user.email,
    phone: '',
    telegramUser: '',
    avatarUrl: '',
    ...stored,
    name: displayName(user.fullName),
    role: user.role,
    sessionStart: new Date(sessionStartTime).toISOString(),
  }), [user, stored, sessionStartTime]);

  const saveProfile = useCallback(({ email, phone, telegramUser, avatarUrl }: StoredProfile) => {
    const next = { email, phone, telegramUser, avatarUrl };
    setStored(next);
    try {
      localStorage.setItem(storageKey(user), JSON.stringify(next));
    } catch (err) {
      console.error('No se pudo guardar el perfil de usuario:', err);
    }
  }, [user]);

  return {
    profile,
    connectionTime,
    sessionStartTime,
    saveProfile,
    logout: signOut,
  };
}
