interface Props { id: string; plate: string; subtitle: string; onClose: () => void }

/** Encabezado de las ventanas de Checklist: vehículo, fecha y cerrar. */
export const DialogHead = ({ id, plate, subtitle, onClose }: Props) => (
  <header className="checklist__head">
    <span><i className="pi pi-truck" aria-hidden="true" /></span>
    <div><h3 id={id}>{plate}</h3><small>{subtitle}</small></div>
    <button type="button" className="celulares__icon-button" aria-label="Cerrar" title="Cerrar" onClick={onClose}>
      <i className="pi pi-times" aria-hidden="true" />
    </button>
  </header>
);
