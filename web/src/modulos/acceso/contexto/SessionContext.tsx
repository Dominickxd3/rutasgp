import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { vigia } from '../../../compartido/conexion/conexion';
import { SESSION_EXPIRED_EVENT } from '../../../compartido/api/api-fetch';
import { fetchSession, login, loginWithGoogle, logout } from '../servicios/session.service';
import { compartirUbicacion, obtenerPunto } from '../servicios/ubicacion.service';
import type { AccessOptions, SessionUser } from '../tipos/session.types';

/** Hora de ingreso de esta pestaña, para «Tiempo conectado» del perfil. */
export const SESSION_START_KEY = 'gp_session_start_time';

interface SessionValue {
  /** undefined mientras se comprueba; null sin sesión. */
  user: SessionUser | null | undefined;
  /** Por qué se muestra el inicio de sesión (sesión vencida o servidor sin respuesta). */
  notice: string;
  options: AccessOptions;
  signIn: (username: string, password: string) => Promise<void>;
  signInWithGoogle: (idToken: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [notice, setNotice] = useState('');
  const [options, setOptions] = useState<AccessOptions>({ googleClientId: null, supportWhatsapp: null });

  useEffect(() => {
    let active = true;
    let espera: number | undefined;
    let dejar = () => {};
    fetchSession().then(
      (session) => { if (active) { setOptions(session.options); setUser(session.user); }
        // Volvió con la sesión abierta: se espera a que el servidor anote el ingreso y no se vuelve a preguntar
        if (active && session.user) espera = window.setTimeout(() => void compartirUbicacion({ preguntar: false }), 5_000);
      },
      (error: Error) => {
        if (!active) return;
        setNotice(error.message);
        setUser(null);
        // No se supo si había sesión: al volver la conexión se empieza de nuevo
        dejar = vigia.escuchar(() => { if (vigia.estado() === 'normal') window.location.reload(); });
      },
    );
    return () => { active = false; dejar(); window.clearTimeout(espera); };
  }, []);

  useEffect(() => {
    const expired = () => {
      setNotice('Tu sesión terminó. Vuelve a ingresar para continuar.');
      setUser(null);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  const enter = useCallback((found: SessionUser) => {
    try { sessionStorage.setItem(SESSION_START_KEY, String(Date.now())); } catch { /* sin almacenamiento */ }
    setNotice('');
    setUser(found);
    void compartirUbicacion({ preguntar: true });
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    enter(await login(username, password));
  }, [enter]);
  const signInWithGoogle = useCallback(async (idToken: string) => {
    enter(await loginWithGoogle(idToken));
  }, [enter]);

  const signOut = useCallback(async () => {
    // Si el servidor no responde la cookie sigue viva: se avisa en lugar de fingir la salida.
    await logout(await obtenerPunto({ preguntar: false, esperaMs: 4_000 }));
    setNotice('');
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, notice, options, signIn, signInWithGoogle, signOut }),
    [user, notice, options, signIn, signInWithGoogle, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession debe usarse dentro de SessionProvider.');
  return value;
}
