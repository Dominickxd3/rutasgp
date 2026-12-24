import { useCallback, useEffect, useRef, useState } from 'react';

import { notifyError } from '../../../compartido/alertas/alerts.store';
import { useSession } from '../contexto/SessionContext';
import { enviarUbicacion, obtenerPunto, permisoUbicacion, type SinPunto } from '../servicios/ubicacion.service';
import { LocationDialog } from './LocationDialog';

/** Quien vuelve con la sesión abierta también comparte su ubicación: sin ella la web queda bloqueada. */
export function LocationPrompt() {
  const { user, located, signOut } = useSession();
  const pendiente = Boolean(user) && !located;
  const [motivo, setMotivo] = useState<SinPunto['motivo'] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const enCurso = useRef(false);

  const activar = useCallback(async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setBuscando(true);
    const resultado = await obtenerPunto({ preguntar: true, esperaMs: 12_000 });
    setBuscando(false);
    enCurso.current = false;
    void enviarUbicacion(resultado);
    setMotivo('motivo' in resultado ? resultado.motivo : null);
  }, []);

  useEffect(() => {
    if (!pendiente) { setMotivo(null); return undefined; }
    void activar();
    let active = true;
    let permiso: PermissionStatus | null = null;
    // Si la persona cambia el permiso en el navegador, se toma sin pedirle otro clic
    const cambio = () => { if (permiso?.state === 'granted') void activar(); };
    void permisoUbicacion().then((estado) => {
      if (!active) return;
      permiso = estado;
      permiso?.addEventListener('change', cambio);
    });
    return () => { active = false; permiso?.removeEventListener('change', cambio); };
  }, [pendiente, activar]);

  if (!motivo || !pendiente) return null;
  return <LocationDialog motivo={motivo} buscando={buscando} onRetry={() => void activar()} cancelLabel="Cerrar sesión"
    onCancel={() => { signOut().catch((error: Error) => notifyError(error.message)); }} />;
}
