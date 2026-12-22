import { useEffect, useRef, type KeyboardEvent } from 'react';

export interface ViewerPhoto { id: string; url: string; control: string }

interface Props {
  photos: ViewerPhoto[];
  /** Foto que se está viendo. */
  current: string;
  onChange: (id: string) => void;
  onClose: () => void;
}

/** Foto del checklist en una ventana flotante, sin salir del reporte. */
export function PhotoViewer({ photos, current, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const index = photos.findIndex((photo) => photo.id === current);
  const photo = photos[index];

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, [current]);

  const move = (step: number) => {
    const next = photos[index + step];
    if (next) onChange(next.id);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
  };
  // close() devuelve el foco a la miniatura. El evento «close» puede llegar tarde: no se espera
  const close = () => { dialog.current?.close(); onClose(); };
  if (!photo) return null;
  return (
    <dialog ref={dialog} className="checklist__viewer" aria-labelledby="checklist-foto"
      onClose={() => { if (!dialog.current?.open) onClose(); }} onKeyDown={onKeyDown}>
      <div className="checklist__viewer-body">
        <header>
          <h3 id="checklist-foto">{photo.control}</h3>
          <span role="status">Foto {index + 1} de {photos.length}</span>
          <button type="button" aria-label="Cerrar foto" onClick={close}><i className="pi pi-times" aria-hidden="true" /></button>
        </header>
        <img key={photo.id} src={photo.url} alt={`Foto de ${photo.control}`} />
        {photos.length > 1 && (
          <footer>
            <button type="button" disabled={index === 0} onClick={() => move(-1)}>
              <i className="pi pi-chevron-left" aria-hidden="true" /> Anterior
            </button>
            <button type="button" disabled={index === photos.length - 1} onClick={() => move(1)}>
              Siguiente <i className="pi pi-chevron-right" aria-hidden="true" />
            </button>
          </footer>
        )}
      </div>
    </dialog>
  );
}
