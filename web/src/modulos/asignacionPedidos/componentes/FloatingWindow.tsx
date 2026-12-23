import { useEffect, useRef, type ReactNode } from 'react';

const CLOSE_MS = 180;

/** Ventana flotante: se cierra con la X o Esc, nunca por tocar afuera. */
export function FloatingWindow({ title, subtitle, icon, tag, className = '', children, footer, onClose }: {
  title: string; subtitle: string; icon?: string; tag?: ReactNode; className?: string; children: ReactNode; footer?: ReactNode; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => clearTimeout(leaving.current);
  }, []);
  function close() {
    if (leaving.current) return;
    leaving.current = setTimeout(onClose, CLOSE_MS);
    dialog.current?.close();
  }
  return <dialog ref={dialog} className={'dispatch-dialog dispatch-dialog--form ' + className} aria-label={title + ', ' + subtitle}
    onClose={close} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="dispatch-dialog__box">
      <header className="dispatch-form__head">
        {icon && <span className="dispatch-dialog__icon"><i className={icon} aria-hidden="true" /></span>}
        <div><h2>{title}</h2><p>{subtitle}</p></div>
        {tag}
        <button type="button" className="dispatch-dialog__close" aria-label="Cerrar" onClick={close}><i className="pi pi-times" aria-hidden="true" /></button>
      </header>
      {children}
      {footer && <footer className="delivery-foot">{footer}</footer>}
    </div>
  </dialog>;
}
