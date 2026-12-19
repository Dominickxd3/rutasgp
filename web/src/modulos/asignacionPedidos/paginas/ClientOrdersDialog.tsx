import { useEffect, useId, useRef, useState } from 'react';

export type DialogOrder = {
  id_pedido: number; numero: string; peso_neto: number; productos?: string | null;
  supervisor_nombre?: string | null; cartera_nombre?: string | null;
  id_vehiculo: number | null; placa: string | null; puede_cargar: boolean;
};
export type DialogVehicle = { id_vehiculo: number; placa: string; kgHoy: number };
export type DialogClient = {
  name: string; type: string | null; route: string; group: string; orders: DialogOrder[]; principalName?: string | null;
};

const weight = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });
const kg = (value: number) => weight.format(value) + ' kg';
const normalize = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Directo, tercero o principal, con un color para distinguirlos de un vistazo. */
export function ClientType({ type }: { type: string | null }) {
  if (!type) return null;
  const tone = /principal/i.test(type) ? 'principal' : /tercero/i.test(type) ? 'tercero' : 'directo';
  return <span className={'dispatch-tag dispatch-tag--type dispatch-tag--' + tone}>{type.replace(/^Cliente\s+/i, '')}</span>;
}

/** Valor único del cliente o «Varios» si sus pedidos traen valores distintos. */
const single = (values: Array<string | null | undefined>, empty: string) => {
  const unique = [...new Set(values.map(value => value?.trim()).filter(Boolean))];
  return unique.length === 1 ? unique[0] as string : unique.length ? 'Varios' : empty;
};

/**
 * Campo de camión: se escribe parte de la placa o se elige de la lista (con flechas y Enter).
 * Avisa al padre el camión elegido, o null mientras lo escrito no sea una placa activa.
 */
export function TruckPicker({ vehicles, disabled, onChange, className = '' }: {
  vehicles: DialogVehicle[]; disabled?: boolean; className?: string;
  onChange: (vehicle: DialogVehicle | null, typing: boolean) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = normalize(text);
  // Primero las placas que empiezan con lo escrito, luego las que lo contienen.
  const matches = vehicles
    .filter(vehicle => !query || normalize(vehicle.placa).includes(query))
    .sort((a, b) => Number(!normalize(a.placa).startsWith(query)) - Number(!normalize(b.placa).startsWith(query))
      || a.placa.localeCompare(b.placa, 'es'));

  function pick(vehicle: DialogVehicle) {
    setText(vehicle.placa);
    setOpen(false);
    onChange(vehicle, false);
  }

  return <div className={'dispatch-modal__truck ' + className}>
    <label htmlFor={id + '-truck'}>Camión</label>
    <input id={id + '-truck'} role="combobox" aria-expanded={open} aria-controls={id + '-list'}
      aria-autocomplete="list" aria-activedescendant={open && matches[active] ? id + '-o' + matches[active].id_vehiculo : undefined}
      value={text} disabled={disabled} placeholder="Escriba o elija la placa" autoComplete="off"
      onClick={() => setOpen(true)}
      onBlur={() => setTimeout(() => setOpen(false), 120)}
      onChange={event => {
        const value = event.target.value;
        setText(value); setActive(0); setOpen(true);
        onChange(vehicles.find(vehicle => normalize(vehicle.placa) === normalize(value)) ?? null, !!value.trim());
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive(index => Math.min(index + 1, matches.length - 1)); }
        if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
        if (event.key === 'Enter' && open && matches[active]) { event.preventDefault(); pick(matches[active]); }
        if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false); }
      }} />
    {open && !disabled && <ul id={id + '-list'} role="listbox" className="dispatch-modal__options">
      {matches.map((vehicle, index) => <li key={vehicle.id_vehiculo} id={id + '-o' + vehicle.id_vehiculo} role="option"
        aria-selected={index === active} className={index === active ? 'is-active' : ''}
        onMouseDown={event => { event.preventDefault(); pick(vehicle); }} onMouseEnter={() => setActive(index)}>
        <span><i className="pi pi-truck" aria-hidden="true" />{vehicle.placa}</span>
        <small>{vehicle.kgHoy ? kg(vehicle.kgHoy) + ' hoy' : 'Sin carga hoy'}</small>
      </li>)}
      {!matches.length && <li className="dispatch-modal__nooption">Ninguna placa coincide con «{text}»</li>}
    </ul>}
  </div>;
}

/** Ventana de consulta con los pedidos de un cliente y el camión de cada uno. */
export function ClientOrdersDialog({ client, onClose }: { client: DialogClient; onClose: () => void }) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLButtonElement>('.dispatch-modal__close')?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); previousFocus?.focus(); };
  }, []);

  return <div className="dispatch-modal" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={dialog} className="dispatch-modal__card" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="dispatch-modal__head">
        <div className="dispatch-modal__title">
          <h2 id={titleId}>{client.name}</h2>
          <ClientType type={client.type} />
          {client.principalName && <span className="dispatch-modal__parent">Tercero de <strong>{client.principalName}</strong></span>}
        </div>
        <button type="button" className="dispatch-modal__close" aria-label="Cerrar" onClick={onClose}>
          <i className="pi pi-times" aria-hidden="true" />
        </button>
        <dl className="dispatch-modal__facts">
          <div><dt>Ruta</dt><dd>{client.route}</dd></div>
          <div><dt>Cartera</dt><dd>{single(client.orders.map(order => order.cartera_nombre), 'Sin cartera')}</dd></div>
          <div><dt>Supervisor</dt><dd title={single(client.orders.map(order => order.supervisor_nombre), '')}>{single(client.orders.map(order => order.supervisor_nombre), 'Sin supervisor')}</dd></div>
          <div><dt>Pedidos</dt><dd>{client.orders.length}</dd></div>
          <div><dt>Peso total</dt><dd>{kg(client.orders.reduce((t, o) => t + o.peso_neto, 0))}</dd></div>
        </dl>
      </header>

      <div className="dispatch-modal__table dispatch-modal__table--view" role="table" aria-label={'Pedidos de ' + client.name}>
        <div className="dispatch-modal__row dispatch-modal__row--head" role="row">
          <span role="columnheader">Pedido</span>
          <span role="columnheader">Producto</span>
          <span role="columnheader" className="dispatch-num">Peso</span>
          <span role="columnheader">Camión</span>
        </div>
        {client.orders.map(order => <div key={order.id_pedido} role="row" className="dispatch-modal__row">
          <span role="cell" className="dispatch-modal__num">{order.numero || order.id_pedido}</span>
          <span role="cell" className="dispatch-modal__product" title={order.productos ?? ''}>{order.productos?.trim() || 'Producto sin descripción'}</span>
          <span role="cell" className="dispatch-num dispatch-modal__kg">{kg(order.peso_neto)}</span>
          <span role="cell">{order.placa
            ? <span className="dispatch-tag dispatch-tag--truck"><i className="pi pi-truck" aria-hidden="true" />{order.placa}</span>
            : order.puede_cargar ? <span className="dispatch-tag dispatch-tag--pending">Sin camión</span>
              : <span className="dispatch-tag dispatch-tag--muted">Bloqueado</span>}</span>
        </div>)}
      </div>
    </div>
  </div>;
}
