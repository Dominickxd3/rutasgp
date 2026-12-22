import { useEffect, useRef, useState } from 'react';

import { answerConfirmation, dismissAlert, dismissAllAlerts, useAlerts, type Alert, type AlertTone } from './alerts.store';
import './alerts.scss';

/** Ícono que se dibuja solo: el círculo primero y luego el signo. */
function AnimatedIcon({ tone }: { tone: AlertTone | 'question' }) {
  return (
    <svg viewBox="0 0 52 52" className={`alert-icon alert-icon--${tone}`} aria-hidden="true">
      <circle cx="26" cy="26" r="23" pathLength={100} />
      {tone === 'success' && <path pathLength={100} d="M15 27 l8 8 l15 -17" />}
      {tone === 'error' && <path pathLength={100} d="M18 18 L34 34 M34 18 L18 34" />}
      {tone === 'warning' && <path pathLength={100} d="M26 14 V29 M26 37 V37.1" />}
      {tone === 'info' && <path pathLength={100} d="M26 38 V24 M26 16 V15.9" />}
      {tone === 'question' && <path pathLength={100} d="M19 20 a7 7 0 1 1 10 6.5 q-3 1.6 -3 5 M26 38.5 V38.6" />}
    </svg>
  );
}

function Toast({ alert }: { alert: Alert }) {
  const [leaving, setLeaving] = useState(false);
  const close = () => setLeaving(true);
  return (
    <div className={`toast toast--${alert.tone} ${leaving ? 'is-leaving' : ''}`}
      onAnimationEnd={(event) => {
        // `toast__time` mide el tiempo (se detiene con el mouse encima); al salir, se quita
        if (event.animationName === 'toast-time') close();
        else if (event.animationName === 'toast-out') dismissAlert(alert.id);
      }}>
      {alert.icon
        ? <span className="toast__icon"><i className={`pi ${alert.icon}`} aria-hidden="true" /></span>
        : <AnimatedIcon tone={alert.tone} />}
      <div className="toast__body">
        <strong>{alert.title}</strong>
        {alert.text && <p>{alert.text}</p>}
        {alert.action && (
          <button type="button" className="toast__action" onClick={() => { alert.action?.run(); close(); }}>
            {alert.action.label} <i className="pi pi-arrow-right" aria-hidden="true" />
          </button>
        )}
      </div>
      <span className="toast__time" />
    </div>
  );
}

function ConfirmationDialog() {
  const { confirmation } = useAlerts();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (confirmation && !ref.current?.open) ref.current?.showModal();
  }, [confirmation]);

  if (!confirmation) return null;
  return (
    <dialog ref={ref} className="confirmation" aria-labelledby="confirmacion-titulo"
      onCancel={(event) => { event.preventDefault(); answerConfirmation(false); }}
      onClick={(event) => { if (event.target === ref.current) answerConfirmation(false); }}>
      <div className="confirmation__content">
        <AnimatedIcon tone={confirmation.danger ? 'warning' : 'question'} />
        <h2 id="confirmacion-titulo">{confirmation.title}</h2>
        {confirmation.text && <p>{confirmation.text}</p>}
        <div className="confirmation__actions">
          <button type="button" className="confirmation__cancel" autoFocus onClick={() => answerConfirmation(false)}>
            {confirmation.cancelLabel ?? 'Cancelar'}
          </button>
          <button type="button" className={`confirmation__accept ${confirmation.danger ? 'is-danger' : ''}`}
            onClick={() => answerConfirmation(true)}>
            {confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Avisos y preguntas de toda la web; se monta una sola vez. */
export function AlertsHost() {
  const { alerts } = useAlerts();
  return (
    <>
      <div className={`toasts ${alerts.length ? 'has-alerts' : ''}`}>
        <div role="log" aria-live="polite" aria-label="Avisos">
          {alerts.map((alert) => <Toast key={alert.id} alert={alert} />)}
        </div>
        {alerts.length > 0 && (
          <button type="button" className="toast__close" onClick={dismissAllAlerts} aria-label={alerts.length > 1 ? 'Cerrar avisos' : 'Cerrar aviso'}>
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        )}
      </div>
      <ConfirmationDialog />
    </>
  );
}
