import { useEffect, useRef } from 'react';
import { ChecklistPhoto } from '../../checklist/componentes/ChecklistPhoto';

/** Una foto a tamaño completo, sobre la ventana abierta. */
export function LargePhoto({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="delivery-large" aria-label={title} onCancel={event => event.stopPropagation()} onClose={event => { event.stopPropagation(); onClose(); }}>
    <header><h3>{title}</h3><button type="button" className="dispatch-dialog__close" aria-label="Cerrar foto" onClick={() => dialog.current?.close()}>
      <i className="pi pi-times" aria-hidden="true" /></button></header>
    <ChecklistPhoto url={url} alt={title} />
  </dialog>;
}
