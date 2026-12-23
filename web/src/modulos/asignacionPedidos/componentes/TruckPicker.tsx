import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Vehicle } from '../tipos/dispatch.types';
import { buscarCamiones, type FiltroCarga } from '../utilidades/buscar-camiones';
import './truck-picker.scss';

const FILTERS: Array<[FiltroCarga, string]> = [['todos', 'Todos'], ['vacios', 'Sin carga'], ['cargados', 'Con carga']];
const GAP = 8;
const MIN_HEIGHT = 340;

/** Elige un camión buscando por placa. Es un `popover`: se ve por encima de la ventana del camión y se cierra al tocar afuera. */
export function TruckPicker({ vehicles, value, placeholder, disabled, closed, onChange }: {
  vehicles: Vehicle[]; value: Vehicle | undefined; placeholder: string; disabled: boolean;
  /** Camiones que ya no aceptan pedidos, con el número de su orden. */
  closed?: Map<number, string>; onChange: (vehicle: Vehicle | undefined) => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [plate, setPlate] = useState('');
  const [filter, setFilter] = useState<FiltroCarga>('todos');
  const visible = buscarCamiones(vehicles, plate, filter);

  // React 18 no escucha «toggle» en un popover
  useEffect(() => {
    const element = panel.current;
    const toggled = (event: Event) => setOpen((event as ToggleEvent).newState === 'open');
    element?.addEventListener('toggle', toggled);
    return () => element?.removeEventListener('toggle', toggled);
  }, []);

  // La lista se abre con el camión elegido a la vista, no siempre desde el primero
  useEffect(() => {
    const list = panel.current?.querySelector<HTMLElement>('.dispatch-picker__list');
    const chosen = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!open || !list || !chosen) return;
    const offset = chosen.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += offset - (list.clientHeight - chosen.offsetHeight) / 2;
  }, [open]);

  function show() {
    const place = button.current?.getBoundingClientRect();
    const element = panel.current;
    if (!place || !element) return;
    if (element.matches(':popover-open')) return element.hidePopover();
    // Sobre el botón, o debajo si arriba no hay lugar; en celular el estilo lo lleva al borde de abajo
    const width = Math.max(place.width, 320);
    element.style.setProperty('--ancho', width + 'px');
    element.style.setProperty('--izquierda', Math.max(GAP, Math.min(place.left, window.innerWidth - width - GAP)) + 'px');
    const below = window.innerHeight - place.bottom;
    const up = place.top >= MIN_HEIGHT || place.top >= below;
    element.style.setProperty('--abajo', up ? window.innerHeight - place.top + GAP + 'px' : 'auto');
    element.style.setProperty('--arriba', up ? 'auto' : place.bottom + GAP + 'px');
    element.style.setProperty('--alto', (up ? place.top : below) - 2 * GAP + 'px');
    setPlate('');
    setFilter('todos');
    element.showPopover();
    element.querySelector('input')?.focus();
  }

  function pick(vehicle: Vehicle) {
    onChange(vehicle);
    panel.current?.hidePopover();
    button.current?.focus();
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      // Sin esto, Esc podría cerrar también la ventana del camión que está detrás
      event.preventDefault();
      event.stopPropagation();
      panel.current?.hidePopover();
      button.current?.focus();
      return;
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && visible.length === 1 && !closed?.has(visible[0].id_vehiculo)) return pick(visible[0]);
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...(panel.current?.querySelectorAll<HTMLButtonElement>('.dispatch-picker__item') ?? [])];
    const next = items.indexOf(document.activeElement as HTMLButtonElement) + (event.key === 'ArrowDown' ? 1 : -1);
    if (next < 0) panel.current?.querySelector('input')?.focus();
    else items[Math.min(next, items.length - 1)]?.focus();
  }

  return <>
    <button ref={button} type="button" className="dispatch-picker__button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} onClick={show}>
      <span>{value ? value.placa : placeholder}</span>
      <i className="pi pi-chevron-down" aria-hidden="true" />
    </button>
    <div ref={panel} {...{ popover: 'auto' }} className="dispatch-picker" role="dialog" aria-labelledby={id} onKeyDown={moveFocus}>
      <h3 id={id}>Seleccionar camión</h3>
      <input type="search" aria-label="Buscar por placa" placeholder="Buscar por placa…" value={plate} onChange={event => setPlate(event.target.value)} />
      <div className="dispatch-picker__filters">
        {FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
      </div>
      <div className="dispatch-picker__list">
        {open && visible.map(vehicle => {
          const chosen = vehicle.id_vehiculo === value?.id_vehiculo;
          const order = closed?.get(vehicle.id_vehiculo);
          return <button key={vehicle.id_vehiculo} type="button" className="dispatch-picker__item" aria-pressed={chosen} disabled={!!order && !chosen}
            title={order ? 'Orden ' + order + ': no acepta más pedidos' : chosen ? 'Toca para quitarlo' : undefined}
            // Tocar el elegido lo quita y deja la lista abierta para escoger otro
            onClick={() => chosen ? onChange(undefined) : pick(vehicle)}>
            <i className="pi pi-truck" aria-hidden="true" />
            <strong>{vehicle.placa}</strong>
            <span className={'dispatch-tag ' + (!order && vehicle.pedidos_a_bordo ? 'dispatch-tag--loaded' : 'dispatch-tag--muted')}>
              {order ? 'Con orden' : !vehicle.pedidos_a_bordo ? 'Sin carga' : vehicle.pedidos_a_bordo === 1 ? '1 pedido' : vehicle.pedidos_a_bordo + ' pedidos'}</span>
            {chosen && <i className="pi pi-check" aria-hidden="true" />}
          </button>;
        })}
        {open && !visible.length && <p className="dispatch-empty">Ningún camión coincide.</p>}
      </div>
    </div>
  </>;
}
