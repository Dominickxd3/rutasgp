import { useEffect, useRef } from 'react';

import type { SinPunto } from '../servicios/ubicacion.service';
import './location-prompt.scss';

const esWindows = /Windows/.test(navigator.userAgent);
const esCelular = /Android|iPhone|iPad/.test(navigator.userAgent);

/** pedir: falta el permiso. bloqueada: el navegador ya no pregunta. apagada: hay permiso, pero el equipo no da el punto. */
const PASO = { SIN_ACEPTAR: 'pedir', BLOQUEADA: 'bloqueada', NO_DISPONIBLE: 'apagada', TIEMPO: 'apagada' } as const;
const TEXTO = {
  pedir: { title: 'Comparte tu ubicación para entrar', accept: 'Compartir ubicación',
    text: 'Sin ella no se puede usar la web. Pulsa el botón y elige «Permitir mientras visitas el sitio», así no se volverá a preguntar.' },
  bloqueada: { title: 'La ubicación está bloqueada', accept: 'Ya la permití', text: 'Sin ella no se puede usar la web y el navegador no vuelve a preguntar. Actívala así:' },
  apagada: { title: 'Tu equipo no dio la ubicación', accept: 'Reintentar', text: 'Sin ella no se puede usar la web. El permiso está dado, pero la ubicación parece apagada en este equipo. Actívala así:' },
};

interface Props {
  motivo: SinPunto['motivo'];
  buscando: boolean;
  onRetry: () => void;
  onCancel: () => void;
  cancelLabel: string;
}

/** Explica cómo activar la ubicación, que es obligatoria para usar la web. */
export function LocationDialog({ motivo, buscando, onRetry, onCancel, cancelLabel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const paso = PASO[motivo];
  const { title, text, accept } = TEXTO[paso];
  return (
    <dialog ref={dialog} className="confirmation" aria-labelledby="ubicacion-titulo" aria-describedby="ubicacion-texto"
      onCancel={(event) => { event.preventDefault(); onCancel(); }}>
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
          <button type="button" className="confirmation__cancel" onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className="confirmation__accept" autoFocus disabled={buscando} onClick={onRetry}>
            {buscando ? 'Buscando…' : accept}
          </button>
        </div>
      </div>
    </dialog>
  );
}
