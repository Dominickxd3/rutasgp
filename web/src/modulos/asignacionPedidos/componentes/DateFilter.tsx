import { useEffect, useRef, useState } from 'react';
import { hoyEnLima } from '../utilidades/dispatch-format';

const GAP = 6;

/** Ícono de filtro que abre la fecha. Solo muestra el día cuando no es hoy, para no confundirlo con el actual. */
export function DateFilter({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const today = hoyEnLima();
  const other = date !== today;

  // React 18 no escucha «toggle» en un popover
  useEffect(() => {
    const element = panel.current;
    const toggled = (event: Event) => setOpen((event as ToggleEvent).newState === 'open');
    element?.addEventListener('toggle', toggled);
    return () => element?.removeEventListener('toggle', toggled);
  }, []);
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const box = button.current!.getBoundingClientRect();
      panel.current!.style.top = box.bottom + GAP + 'px';
      panel.current!.style.right = document.documentElement.clientWidth - box.right + 'px';
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, other]);

  const label = 'Filtrar por fecha' + (other ? ', viendo ' + date.split('-').reverse().join('/') : '');
  return <>
    <button ref={button} type="button" className="dispatch-filter" aria-label={label} title="Filtrar por fecha" aria-expanded={open}
      {...{ popovertarget: 'filtro-fecha' }}>
      {other && <span>{date.split('-').reverse().join('/')}</span>}<i className="pi pi-filter" aria-hidden="true" /></button>
    <div ref={panel} id="filtro-fecha" {...{ popover: 'auto' }} className="dispatch-filter__panel">
      <label>Fecha<input type="date" value={date} max={today}
        onChange={event => { if (event.target.value && event.target.value <= today) onChange(event.target.value); }} /></label>
      {other && <button type="button" className="dispatch-btn" onClick={() => { onChange(today); panel.current?.hidePopover(); }}>Volver a hoy</button>}
    </div>
  </>;
}
