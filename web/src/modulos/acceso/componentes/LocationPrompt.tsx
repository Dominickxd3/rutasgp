import { useCallback, useEffect, useRef, useState } from 'react';

import { notifySuccess } from '../../../compartido/alertas/alerts.store';
import { LOCATION_LATER_KEY, LOCATION_WORKED_KEY, useSession } from '../contexto/SessionContext';
import { enviarUbicacion, obtenerPunto, permisoUbicacion } from '../servicios/ubicacion.service';
import { alEntrar, explicarFallo } from '../utilidades/aviso-ubicacion';
import './location-prompt.scss';

/** pedir: falta el permiso. bloqueada: el navegador ya no pregunta. apagada: hay permiso, pero el equipo no da el punto. */
type Paso = 'pedir' | 'bloqueada' | 'apagada';

// En localStorage: vale para todas las pestañas y al volver a abrir el navegador
const marcada = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const marcar = (key: string) => { try { localStorage.setItem(key, '1'); } catch { /* sin almacenamiento */ } };

const esWindows = /Windows/.test(navigator.userAgent);
const esCelular = /Android|iPhone|iPad/.test(navigator.userAgent);

const TEXTO: Record<Paso, { title: string; text: string; accept: string }> = {
  pedir: { title: 'Activa tu ubicación', accept: 'Activar ubicación',
    text: 'Por seguridad se registra desde dónde entras y sales. Pulsa el botón y elige «Permitir mientras visitas el sitio». Con «Permitir esta vez», el navegador volverá a preguntar.' },
  bloqueada: { title: 'La ubicación está bloqueada', accept: 'Ya la permití', text: 'El navegador no vuelve a preguntar. Actívala así:' },
  apagada: { title: 'Tu equipo no dio la ubicación', accept: 'Reintentar', text: 'El permiso está dado, pero la ubicación parece apagada en este equipo. Actívala así:' },
};

/** Al entrar a la web pide la ubicación o explica cómo activarla. No impide trabajar: queda anotado el motivo. */
export function LocationPrompt() {
  const { user } = useSession();
  const username = user?.username;
  const dialog = useRef<HTMLDialogElement>(null);
  const [paso, setPaso] = useState<Paso | null>(null);
  const [buscando, setBuscando] = useState(false);

  const enCurso = useRef(false);

  /** automatico: al entrar, sin que la persona haya pulsado nada. */
  const activar = useCallback(async (automatico: boolean) => {
    if (enCurso.current) return;
    enCurso.current = true;
    setBuscando(true);
    const resultado = await obtenerPunto({ preguntar: true, esperaMs: 12_000 });
    setBuscando(false);
    enCurso.current = false;
    void enviarUbicacion(resultado);
    if ('motivo' in resultado) {
      if (automatico && !explicarFallo(marcada(LOCATION_LATER_KEY), marcada(LOCATION_WORKED_KEY))) return;
      setPaso(resultado.motivo === 'BLOQUEADA' ? 'bloqueada' : resultado.motivo === 'SIN_ACEPTAR' ? 'pedir' : 'apagada');
      return;
    }
    marcar(LOCATION_WORKED_KEY);
    setPaso(null);
    if (!automatico) notifySuccess('Ubicación activada');
  }, []);

  useEffect(() => {
    if (!username) { setPaso(null); return undefined; }
    let active = true;
    let permiso: PermissionStatus | null = null;
    // Si la persona cambia el permiso en el navegador, se toma sin pedirle otro clic
    const cambio = () => { if (permiso?.state === 'granted') void activar(false); };
    void permisoUbicacion().then((estado) => {
      if (!active) return;
      permiso = estado;
      permiso?.addEventListener('change', cambio);
      const accion = alEntrar(estado?.state, marcada(LOCATION_LATER_KEY), marcada(LOCATION_WORKED_KEY));
      if (accion === 'tomar') void activar(true);
      else if (accion !== 'nada') setPaso(accion);
    });
    return () => { active = false; permiso?.removeEventListener('change', cambio); };
  }, [username, activar]);

  const abierto = paso !== null;
  useEffect(() => {
    if (abierto && !dialog.current?.open) dialog.current?.showModal();
    if (!abierto) dialog.current?.close();
  }, [abierto]);

  if (!paso || !username) return null;
  const despues = () => {
    marcar(LOCATION_LATER_KEY);
    void enviarUbicacion({ motivo: paso === 'bloqueada' ? 'BLOQUEADA' : paso === 'apagada' ? 'NO_DISPONIBLE' : 'SIN_ACEPTAR' });
    setPaso(null);
  };
  const { title, text, accept } = TEXTO[paso];
  return (
    <dialog ref={dialog} className="confirmation" aria-labelledby="ubicacion-titulo" aria-describedby="ubicacion-texto" onClose={despues}>
      <div className="confirmation__content location-prompt">
        <span className="location-prompt__icon" aria-hidden="true"><i className="pi pi-map-marker" /></span>
        <h2 id="ubicacion-titulo">{title}</h2>
        <p id="ubicacion-texto">{text}</p>
        {paso === 'bloqueada' && (
          <ol>
            <li>Pulsa el ícono que está junto a la dirección de la página, arriba.</li>
            <li>En «Ubicación», elige «Permitir».</li>
          </ol>
        )}
        {paso === 'apagada' && (
          <ol>
            {esCelular ? <li>Abre los ajustes del teléfono y enciende «Ubicación».</li>
              : esWindows ? <li>En Windows: Configuración → Privacidad y seguridad → Ubicación. Enciende «Servicios de ubicación» y el acceso de las aplicaciones.</li>
                : <li>En los ajustes de tu equipo, permite la ubicación para el navegador.</li>}
            <li>Vuelve aquí y pulsa «Reintentar».</li>
          </ol>
        )}
        {paso === 'apagada' && esWindows && <a href="ms-settings:privacy-location">Abrir la configuración de Windows</a>}
        <div className="confirmation__actions">
          <button type="button" className="confirmation__cancel" onClick={despues}>Ahora no</button>
          <button type="button" className="confirmation__accept" autoFocus disabled={buscando} onClick={() => void activar(false)}>
            {buscando ? 'Buscando…' : accept}
          </button>
        </div>
      </div>
    </dialog>
  );
}
