import { useEffect, useRef, type KeyboardEvent } from 'react';

import { ChecklistPhoto } from './ChecklistPhoto';

export interface ViewerPhoto {
  id: string;
  url: string;
  /** Número de la pregunta en el checklist. */
  question: number;
  control: string;
  criterion?: string | null;
  answer: string;
  failed: boolean;
}

interface Props {
  photos: ViewerPhoto[];
  /** Cuántas preguntas tiene el checklist. */
  questions: number;
  /** Foto que se está viendo. */
  current: string;
  onChange: (id: string) => void;
  onClose: () => void;
}

/** Fotos del checklist, pregunta por pregunta, en una ventana flotante sin salir del reporte. */
export function PhotoViewer({ photos, questions, current, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const index = photos.findIndex((photo) => photo.id === current);
  const photo = photos[index];

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, [current]);

  // Primero las demás fotos de la misma pregunta; después, la pregunta que sigue
  const previous = photos[index - 1];
  const next = photos[index + 1];
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft' && previous) onChange(previous.id);
    if (event.key === 'ArrowRight' && next) onChange(next.id);
  };
  // close() devuelve el foco a la miniatura. El evento «close» puede llegar tarde: no se espera
  const close = () => { dialog.current?.close(); onClose(); };
  if (!photo) return null;
  const same = photos.filter((item) => item.question === photo.question);
  const label = (target: ViewerPhoto | undefined, text: string) =>
    (same.length > 1 && target?.question === photo.question ? `Foto ${text}` : `Pregunta ${text}`);
  return (
    <dialog ref={dialog} className="checklist__viewer" aria-labelledby="checklist-foto"
      onClose={() => { if (!dialog.current?.open) onClose(); }} onKeyDown={onKeyDown}>
      <div className="checklist__viewer-body">
        <header>
          <span role="status">Pregunta {photo.question} de {questions}
            {same.length > 1 && ` · Foto ${same.indexOf(photo) + 1} de ${same.length}`}</span>
          <h3 id="checklist-foto">{photo.control}</h3>
          <p>
            <em className={`accesos__tag ${photo.failed ? 'is-bad' : photo.answer === 'Sí' ? 'is-ok' : ''}`}>{photo.answer}</em>
            {photo.criterion}
          </p>
          <button type="button" aria-label="Cerrar foto" onClick={close}><i className="pi pi-times" aria-hidden="true" /></button>
        </header>
        <ChecklistPhoto key={photo.id} url={photo.url} alt={`Foto de ${photo.control}`} />
        {photos.length > 1 && (
          <footer>
            <button type="button" disabled={!previous} onClick={() => previous && onChange(previous.id)}>
              <i className="pi pi-chevron-left" aria-hidden="true" /> {label(previous, 'anterior')}
            </button>
            <button type="button" disabled={!next} onClick={() => next && onChange(next.id)}>
              {label(next, 'siguiente')} <i className="pi pi-chevron-right" aria-hidden="true" />
            </button>
          </footer>
        )}
      </div>
    </dialog>
  );
}
