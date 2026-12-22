import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { repartir } from '../tiempoReal/reparto';
import { vigia } from './conexion';
// Va dentro del programa: sin conexión no se podría descargar
import logo from './logo.png?inline';
import './reconexion.scss';

/** Cubre la web mientras no hay conexión. Lo que se estaba haciendo queda debajo, sin perderse. */
export function PantallaReconexion() {
  const perdida = useSyncExternalStore(vigia.escuchar, vigia.estado) === 'perdida';
  const ventana = useRef<HTMLDialogElement>(null);
  const [pulsado, setPulsado] = useState(false);

  useEffect(() => {
    const sospechar = () => void vigia.sospechar();
    const volvio = () => vigia.revisar();
    window.addEventListener('offline', sospechar);
    window.addEventListener('online', volvio);
    return () => { window.removeEventListener('offline', sospechar); window.removeEventListener('online', volvio); };
  }, []);

  useEffect(() => {
    if (!perdida) return undefined;
    const dialogo = ventana.current;
    dialogo?.showModal();
    return () => {
      dialogo?.close();
      setPulsado(false);
      // Todas las pantallas vuelven a leer sus datos
      repartir([], true);
    };
  }, [perdida]);

  if (!perdida) return null;
  return (
    // El navegador deja cerrarla con un segundo Esc aunque se cancele el primero: se vuelve a abrir
    <dialog ref={ventana} className="reconexion" aria-labelledby="reconexion-titulo"
      onKeyDown={(event) => { if (event.key === 'Escape') event.preventDefault(); }}
      onCancel={(event) => event.preventDefault()}
      onClose={() => { if (vigia.estado() === 'perdida' && ventana.current?.open === false) ventana.current.showModal(); }}>
      <div className="reconexion__card">
        <section className="reconexion__text">
          <div className="reconexion__brand"><img src={logo} alt="" /><div><b>RUTAS GP</b><span>Grupo Pecuario</span></div></div>
          <div className="reconexion__badge">Conexión interrumpida</div>
          <h1 id="reconexion-titulo">Estaremos de vuelta en breve.</h1>
          <p>Estamos intentando restablecer la conexión con el servidor. No cierres ni recargues esta página: seguirás donde estabas.</p>
          <div className="reconexion__bar" aria-hidden="true" />
          <p className="reconexion__status" role="status">{pulsado ? 'Revisando el servidor…' : 'Reconectando automáticamente'}</p>
          <button type="button" disabled={pulsado}
            onClick={() => { setPulsado(true); vigia.revisar(); window.setTimeout(() => setPulsado(false), 3_000); }}>Reintentar ahora</button>
        </section>
        <section className="reconexion__map" aria-hidden="true">
          <div className="reconexion__streets" />
          <svg viewBox="0 0 440 540" preserveAspectRatio="xMidYMid slice">
            <path d="M-10 170 90 130Q112 120 122 98L160-10M450 60 330 100Q300 112 306 142L330 210M450 350 270 420Q240 434 250 462L276 550" />
            <circle cx="82" cy="133" r="5" /><circle cx="350" cy="93" r="5" /><circle cx="366" cy="383" r="5" />
          </svg>
          <div className="reconexion__wave" /><div className="reconexion__wave" />
          <div className="reconexion__tile">
            <div className="reconexion__road" />
            <div className="reconexion__truck">
              <div className="reconexion__box"><img src={logo} alt="" /></div>
              <div className="reconexion__cab" /><div className="reconexion__chassis" />
              <i className="reconexion__wheel" /><i className="reconexion__wheel" />
            </div>
          </div>
          <div className="reconexion__recovering">Conexión en recuperación</div>
        </section>
      </div>
    </dialog>
  );
}
