import { useEffect, useState } from 'react';
import { useDispatchDays } from '../hooks/useDispatchDays';
import { hoyEnLima, lunesDe, moverDia, ultimoDia } from '../utilidades/dispatch-format';
import './week-calendar.scss';

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', ...options });
  return (day: string) => formatter.format(new Date(day + 'T00:00:00Z'));
};
const weekday = format({ weekday: 'short' });
const month = format({ month: 'long', year: 'numeric' });
const full = format({ weekday: 'long', day: 'numeric', month: 'long' });

/** Semana con los pedidos de cada día. Las flechas solo cambian de semana; el día se elige tocándolo. */
export function WeekCalendar({ date, disabled = false, onChange }: { date: string; disabled?: boolean; onChange: (date: string) => void }) {
  const [monday, setMonday] = useState(() => lunesDe(date));
  useEffect(() => setMonday(lunesDe(date)), [date]);
  const counts = useDispatchDays(monday);
  const today = hoyEnLima();
  const last = ultimoDia();
  const week = Array.from({ length: 7 }, (_, index) => moverDia(monday, index));

  return <section className="dispatch-week" aria-label="Pedidos por día">
    <header>
      <button type="button" aria-label="Semana anterior" title="Semana anterior" onClick={() => setMonday(moverDia(monday, -7))}><i className="pi pi-chevron-left" aria-hidden="true" /></button>
      {/* El jueves decide el mes de una semana partida entre dos */}
      <strong aria-live="polite">{month(week.includes(date) ? date : week[3])}</strong>
      <button type="button" aria-label="Semana siguiente" title="Semana siguiente" disabled={moverDia(monday, 7) > last} onClick={() => setMonday(moverDia(monday, 7))}><i className="pi pi-chevron-right" aria-hidden="true" /></button>
      <button type="button" className="dispatch-week__today" disabled={disabled} onClick={() => { setMonday(lunesDe(today)); if (date !== today) onChange(today); }}>Hoy</button>
    </header>
    <div>{week.map(day => {
      const count = counts?.get(day) ?? 0;
      return <button key={day} type="button" aria-pressed={day === date} aria-current={day === today ? 'date' : undefined} disabled={disabled || day > last}
        aria-label={full(day) + (counts ? count === 1 ? ', 1 pedido' : `, ${count || 'sin'} pedidos` : '')} onClick={() => { if (day !== date) onChange(day); }}>
        <span>{weekday(day).replace('.', '')}</span><strong>{Number(day.slice(8))}</strong><small>{!counts ? '…' : count || '—'}</small>
      </button>;
    })}</div>
  </section>;
}
