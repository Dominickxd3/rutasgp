import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { vigia } from '../../../compartido/conexion/conexion';
import { SESSION_EXPIRED_EVENT } from '../../../compartido/api/api-fetch';
import { fetchSession, login, loginWithGoogle, logout } from '../servicios/session.service';
import { obtenerPunto } from '../servicios/ubicacion.service';
import type { AccessOptions, SessionUser } from '../tipos/session.types';

/** Hora de ingreso de esta pestaña, para «Tiempo conectado» del perfil. */
export const SESSION_START_KEY = 'gp_session_start_time';
/** La persona eligió «Ahora no» en la ventana de ubicación; vale hasta el siguiente ingreso. */
export const LOCATION_LATER_KEY = 'gp_ubicacion_despues';
/** Este navegador ya dio la ubicación alguna vez: no se vuelve a abrir la ventana por una lectura fallida. */
export const LOCATION_WORKED_KEY = 'gp_ubicacion_activada';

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
    let dejar = () => {};
    fetchSession().then(
      (session) => { if (active) { setOptions(session.options); setUser(session.user); } },
      (error: Error) => {
        if (!active) return;
        setNotice(error.message);
        setUser(null);
        // No se supo si había sesión: al volver la conexión se empieza de nuevo
        dejar = vigia.escuchar(() => { if (vigia.estado() === 'normal') window.location.reload(); });
      },
    );
    return () => { active = false; dejar(); };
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
    try { sessionStorage.setItem(SESSION_START_KEY, String(Date.now())); localStorage.removeItem(LOCATION_LATER_KEY); } catch { /* sin almacenamiento */ }
    setNotice('');
    setUser(found);
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    enter(await login(username, password));
  }, [enter]);
  const signInWithGoogle = useCallback(async (idToken: string) => {
    enter(await loginWithGoogle(idToken));
  }, [enter]);

  const signOut = useCallback(async () => {
    // Si el servidor no responde la cookie sigue viva: se avisa en lugar de fingir la salida.
    await logout(await obtenerPunto({ preguntar: false, esperaMs: 3_000 }));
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
