import { useDismiss } from '../../../compartido/hooks/useDismiss';
import type { LocationRow } from '../tipos/location.types';

export interface LocationRowActions {
  onOpen: (row: LocationRow) => void;
  onEdit: (row: LocationRow) => void;
  onShowOnMap: (row: LocationRow) => void;
  onHistory: (row: LocationRow) => void;
  onToggleActive: (row: LocationRow) => void;
}

interface Props extends LocationRowActions {
  row: LocationRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Por qué no se puede editar la forma desde la web (texto del botón deshabilitado). */
export function editBlockedReason(row: LocationRow): string | null {
  if (!row.editable) return 'No se pudieron leer las geocercas de sede del servidor';
  return null;
}

/** Lápiz siempre visible y menú «…» con las acciones de la fila según su estado. */
export function LocationRowMenu({ row, open, onOpenChange, onOpen, onEdit, onShowOnMap, onHistory, onToggleActive }: Props) {
  const ref = useDismiss<HTMLSpanElement>(open, () => onOpenChange(false));
  const blocked = editBlockedReason(row);
  const auditable = row.storage === 'servidor';
  const run = (action: (target: LocationRow) => void) => () => { onOpenChange(false); action(row); };

  return (
    <span role="cell" className="ubicaciones__actions" ref={ref}>
      <button type="button" className="ubicaciones__icon-button" aria-label={`Editar ${row.name}`}
        title={blocked ?? 'Editar ubicación'} disabled={blocked !== null} onClick={() => onEdit(row)}>
        <i className="pi pi-pencil" aria-hidden="true" />
      </button>
      <button type="button" className="ubicaciones__icon-button" aria-label={`Más acciones de ${row.name}`}
        aria-haspopup="menu" aria-expanded={open} onClick={() => onOpenChange(!open)}>
        <i className="pi pi-ellipsis-h" aria-hidden="true" />
      </button>
      {open && (
        <span className="ubicaciones__menu-list" role="menu" aria-label={`Acciones de ${row.name}`}>
          <button type="button" role="menuitem" onClick={run(onOpen)}>
            <i className="pi pi-eye" aria-hidden="true" /> Ver ficha
          </button>
          <button type="button" role="menuitem" disabled={blocked !== null} title={blocked ?? undefined} onClick={run(onEdit)}>
            <i className="pi pi-pencil" aria-hidden="true" /> Editar ubicación
          </button>
          <button type="button" role="menuitem" onClick={run(onShowOnMap)}>
            <i className="pi pi-map-marker" aria-hidden="true" /> Ver en mapa
          </button>
          {auditable && (
            <button type="button" role="menuitem" onClick={run(onHistory)}>
              <i className="pi pi-history" aria-hidden="true" /> Historial de cambios
            </button>
          )}
          {row.editable && (
            <>
              <span className="ubicaciones__menu-separator" role="separator" />
              <button type="button" role="menuitem" className={row.active ? 'is-danger' : 'is-success'} onClick={run(onToggleActive)}>
                <i className="pi pi-power-off" aria-hidden="true" /> {row.active ? 'Desactivar' : 'Activar'}
              </button>
            </>
          )}
        </span>
      )}
    </span>
  );
}
