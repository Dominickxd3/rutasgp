import { useEffect, useRef, useState } from 'react';
import { hoyEnLima, moverDia } from '../utilidades/dispatch-format';
import './dispatch-order.scss';

const GAP = 6;

/** Ícono de filtro que abre la fecha. Solo muestra el día cuando no es hoy; con `calendar`, siempre y con un calendario. */
export function DateFilter({ date, onChange, calendar = false, max = hoyEnLima() }: {
  date: string; onChange: (date: string) => void; calendar?: boolean; max?: string;
}) {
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
    <button ref={button} type="button" className="dispatch-datefilter" aria-label={label} title="Filtrar por fecha" aria-expanded={open}
      {...{ popovertarget: 'filtro-fecha' }}>
      {calendar && <i className="pi pi-calendar" aria-hidden="true" />}
      {(other || calendar) && <span>{date.split('-').reverse().join('/')}</span>}<i className={calendar ? 'pi pi-chevron-down' : 'pi pi-filter'} aria-hidden="true" /></button>
    <div ref={panel} id="filtro-fecha" {...{ popover: 'auto' }} className="dispatch-datefilter__panel">
      <label>Fecha<input type="date" value={date} max={max}
        onChange={event => { if (event.target.value && event.target.value <= max) onChange(event.target.value); }} /></label>
      {max > today && date !== moverDia(today, 1) && <button type="button" className="dispatch-btn" onClick={() => { onChange(moverDia(today, 1)); panel.current?.hidePopover(); }}>Ver mañana</button>}
      {other && <button type="button" className="dispatch-btn" onClick={() => { onChange(today); panel.current?.hidePopover(); }}>Volver a hoy</button>}
    </div>
  </>;
}
