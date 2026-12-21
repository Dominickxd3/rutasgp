import { useEffect, useRef } from 'react';

interface Props { username: string; whatsapp: string | null; onClose: () => void }

/** «51987654321» → «+51 987 654 321». */
function formatPhone(digits: string): string {
  return `+${digits.replace(/^(51)(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4')}`;
}

/** Ventana de ayuda: solo Sistemas puede cambiar la contraseña. */
export function PasswordHelp({ username, whatsapp, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);

  const who = username.trim() ? ` Mi usuario es ${username.trim()}.` : '';
  const message = `Hola, necesito recuperar mi contraseña de Distribución de rutas.${who} ¿Me pueden ayudar?`;
  return (
    <dialog ref={ref} className="password-help" aria-labelledby="ayuda-clave-titulo" onClose={onClose}
      onClick={(event) => { if (event.target === ref.current) ref.current?.close(); }}>
      <div className="password-help__content">
        <header>
          <h2 id="ayuda-clave-titulo">¿Olvidaste tu contraseña?</h2>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Cerrar">
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        </header>
        <span className="password-help__icon"><i className="pi pi-whatsapp" aria-hidden="true" /></span>
        {whatsapp ? (
          <>
            <p>Para recuperar tu contraseña, comunícate con el área de Sistemas por WhatsApp:</p>
            <strong>{formatPhone(whatsapp)}</strong>
            <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
              <i className="pi pi-whatsapp" aria-hidden="true" /> Escribir por WhatsApp
            </a>
          </>
        ) : <p>Para recuperar tu contraseña, comunícate con el área de Sistemas.</p>}
        <small>Ten a la mano tu usuario o tu DNI para que te ayuden más rápido.</small>
      </div>
    </dialog>
  );
}
