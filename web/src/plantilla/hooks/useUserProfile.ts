import { useCallback, useEffect, useMemo, useState } from 'react';

import { SESSION_START_KEY, useSession } from '../../modulos/acceso/contexto/SessionContext';
import type { SessionUser } from '../../modulos/acceso/tipos/session.types';
import { displayName } from '../../modulos/acceso/utilidades/person-name';
import { loadPhoto, preparePhoto, savePhoto } from '../servicios/foto-perfil.service';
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
type StoredProfile = Pick<UserProfile, 'email' | 'phone' | 'telegramUser'>
  /** Antes la foto también quedaba aquí: se pasa al servidor y se borra. */
  & { avatarUrl?: string };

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

  const [avatarUrl, setAvatarUrl] = useState('');
  useEffect(() => () => { if (avatarUrl.startsWith('blob:')) URL.revokeObjectURL(avatarUrl); }, [avatarUrl]);

  const store = useCallback((next: StoredProfile) => {
    setStored(next);
    try {
      localStorage.setItem(storageKey(user), JSON.stringify(next));
    } catch (err) {
      console.error('No se pudo guardar el perfil de usuario:', err);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    const { avatarUrl: old, ...contact } = loadStoredProfile(user);
    const load = async () => {
      let photo = await loadPhoto();
      if (old) {
        if (!photo) {
          photo = await preparePhoto(await (await fetch(old)).blob()).catch(() => null);
          if (photo) await savePhoto(photo);
        }
        if (active) store(contact as StoredProfile);
      }
      if (active) setAvatarUrl(photo ? URL.createObjectURL(photo) : '');
    };
    // Si el servidor no puede, se sigue viendo la de este navegador y se reintenta al volver a entrar
    load().catch(() => { if (active) setAvatarUrl(old ?? ''); });
    return () => { active = false; };
  }, [user, store]);

  const profile = useMemo<UserProfile>(() => ({
    email: user.email,
    phone: '',
    telegramUser: '',
    ...stored,
    avatarUrl,
    name: displayName(user.fullName),
    role: user.role,
    sessionStart: new Date(sessionStartTime).toISOString(),
  }), [user, stored, avatarUrl, sessionStartTime]);

  /** `photo`: undefined = no cambió; null = quitarla. */
  const saveProfile = useCallback(async ({ email, phone, telegramUser }: UserProfile, photo?: Blob | null) => {
    if (photo !== undefined) {
      await savePhoto(photo);
      setAvatarUrl(photo ? URL.createObjectURL(photo) : '');
    }
    // Una foto antigua que no se pudo pasar al servidor no se pierde al cambiar el teléfono
    const pending = photo === undefined ? stored.avatarUrl : undefined;
    store({ email, phone, telegramUser, ...(pending ? { avatarUrl: pending } : {}) });
  }, [store, stored.avatarUrl]);

  return {
    profile,
    connectionTime,
    sessionStartTime,
    saveProfile,
    logout: signOut,
  };
}
